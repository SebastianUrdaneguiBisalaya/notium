//! Search over the current title and content of notes and canvases.
//!
//! Each note and canvas keeps normalized copies of its searchable text in
//! `search_entries`: lowercase and without diacritics, so `cafe` finds `Café`.
//! The rows are replaced in the same transaction that writes a revision and
//! removed with the item. Searches join the active views, so trashed or hidden
//! items are never returned and moving items to or from the trash needs no
//! index changes.

use std::collections::{HashMap, HashSet};

use serde::Serialize;
use specta::Type;
use turso::{Connection, Value, params};
use unicode_normalization::{UnicodeNormalization, char::is_combining_mark};

use notium_db::{Database, connect, exists};

/// The most results a search can return.
pub const MAX_RESULTS: u32 = 200;
/// The number of results returned when the caller does not choose a limit.
pub const DEFAULT_RESULTS: u32 = 50;
/// The most words of a query that are used.
pub const MAX_TERMS: usize = 16;
/// The longest query word that is used, in characters.
pub const MAX_TERM_CHARS: usize = 100;

const TITLE_WEIGHT: u32 = 8;
const TEXT_WEIGHT: u32 = 1;
const WORD_START_FACTOR: u32 = 2;
const PHRASE_IN_TITLE_BONUS: u32 = 16;
const EXACT_TITLE_BONUS: u32 = 32;

/// The kind of item a search result refers to.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub enum SearchItemKind {
    /// A Markdown note.
    Note,
    /// A canvas.
    Canvas,
}

impl SearchItemKind {
    fn as_str(self) -> &'static str {
        match self {
            Self::Note => "note",
            Self::Canvas => "canvas",
        }
    }
}

/// A searchable part of a note or canvas.
#[derive(Clone, Debug, PartialEq, Eq, Hash, Serialize, Type)]
#[serde(tag = "part", content = "id", rename_all = "camelCase")]
pub enum SearchPart {
    /// The title of a note or canvas.
    Title,
    /// The Markdown of a note.
    Content,
    /// A canvas node: the Markdown of a text card or the label of a group.
    Node(String),
    /// The label of a canvas edge.
    Edge(String),
}

impl SearchPart {
    fn columns(&self) -> (&'static str, &str) {
        match self {
            Self::Title => ("title", ""),
            Self::Content => ("content", ""),
            Self::Node(id) => ("node", id),
            Self::Edge(id) => ("edge", id),
        }
    }

    fn from_columns(part: &str, id: String) -> Option<Self> {
        match part {
            "title" => Some(Self::Title),
            "content" => Some(Self::Content),
            "node" => Some(Self::Node(id)),
            "edge" => Some(Self::Edge(id)),
            _ => None,
        }
    }

    fn weight(&self) -> u32 {
        match self {
            Self::Title => TITLE_WEIGHT,
            Self::Content | Self::Node(_) | Self::Edge(_) => TEXT_WEIGHT,
        }
    }
}

/// A note or canvas that matches a search.
#[derive(Debug, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct SearchResult {
    /// Whether the result is a note or a canvas.
    pub kind: SearchItemKind,
    /// The note or canvas ID.
    pub id: String,
    /// The title of the current revision.
    pub title: String,
    /// The containing folder, or no folder at the workspace root.
    pub folder_id: Option<String>,
    /// The parts that contain at least one query word, title first.
    pub matches: Vec<SearchPart>,
}

/// A failure from a search.
#[derive(Debug, thiserror::Error, Serialize, Type)]
#[serde(tag = "code", content = "detail", rename_all = "camelCase")]
pub enum SearchError {
    /// The requested workspace is missing or in the trash.
    #[error("Workspace not found")]
    WorkspaceNotFound,
    /// Turso could not complete the operation.
    #[error("Database operation failed: {0}")]
    Database(String),
}

impl From<turso::Error> for SearchError {
    fn from(error: turso::Error) -> Self {
        Self::Database(error.to_string())
    }
}

/// Lowercases text and removes diacritics, so different spellings compare equal.
pub fn normalize(text: &str) -> String {
    text.nfkd()
        .filter(|character| !is_combining_mark(*character))
        .flat_map(char::to_lowercase)
        .collect()
}

/// Splits a query into the distinct normalized words that a result must contain.
pub fn terms(query: &str) -> Vec<String> {
    let mut seen = HashSet::new();
    normalize(query)
        .split(|character: char| !character.is_alphanumeric())
        .filter(|term| !term.is_empty())
        .map(|term| term.chars().take(MAX_TERM_CHARS).collect::<String>())
        .filter(|term| seen.insert(term.clone()))
        .take(MAX_TERMS)
        .collect()
}

fn is_tag_character(character: char) -> bool {
    character.is_alphanumeric() || matches!(character, '_' | '-' | '/')
}

/// The normalized `#tags` of a query.
fn tags(query: &str) -> Vec<String> {
    normalize(query)
        .split_whitespace()
        .filter(|word| {
            word.strip_prefix('#')
                .is_some_and(|name| !name.is_empty() && name.chars().all(is_tag_character))
        })
        .map(str::to_owned)
        .collect()
}

/// Whether normalized text has a tag, or one nested below it such as `#tag/child`.
fn has_tag(text: &str, tag: &str) -> bool {
    text.match_indices(tag).any(|(position, _)| {
        starts_word(text, position)
            && text[position + tag.len()..]
                .chars()
                .next()
                .is_none_or(|next| next == '/' || !is_tag_character(next))
    })
}

/// Replaces the indexed text of a note or canvas within the caller's transaction.
///
/// The item must already exist. Empty parts are not stored.
///
/// # Errors
///
/// Returns an error if storage fails.
pub async fn replace(
    connection: &Connection,
    kind: SearchItemKind,
    item_id: &str,
    parts: &[(SearchPart, &str)],
) -> turso::Result<()> {
    remove(connection, kind, &[item_id.to_owned()]).await?;
    let owner = match kind {
        SearchItemKind::Note => "SELECT workspace_id FROM documents WHERE id = ?2",
        SearchItemKind::Canvas => "SELECT workspace_id FROM canvases WHERE id = ?2",
    };
    let sql = format!(
        "INSERT INTO search_entries (workspace_id, item_kind, item_id, part, part_id, text)
         VALUES (({owner}), ?1, ?2, ?3, ?4, ?5)"
    );
    for (part, text) in parts {
        let text = normalize(text);
        if text.trim().is_empty() {
            continue;
        }
        let (part, part_id) = part.columns();
        connection
            .execute(
                &sql,
                params![kind.as_str(), item_id, part, part_id, text.as_str()],
            )
            .await?;
    }
    Ok(())
}

/// Removes the indexed text of notes or canvases within the caller's transaction.
///
/// # Errors
///
/// Returns an error if storage fails.
pub async fn remove(
    connection: &Connection,
    kind: SearchItemKind,
    item_ids: &[String],
) -> turso::Result<()> {
    for item_id in item_ids {
        connection
            .execute(
                "DELETE FROM search_entries WHERE item_kind = ?1 AND item_id = ?2",
                params![kind.as_str(), item_id.as_str()],
            )
            .await?;
    }
    Ok(())
}

/// Finds the active notes and canvases in a workspace that contain every
/// word of a query, ranked by relevance.
///
/// Matching ignores letter case and diacritics and finds words inside longer
/// words. Matches in titles rank higher than matches in content, and matches
/// at the start of a word rank higher than matches inside one. A query
/// without words returns no results. A `#tag` word only matches that tag or
/// one nested below it. `limit` defaults to [`DEFAULT_RESULTS`]
/// and is capped at [`MAX_RESULTS`].
///
/// # Errors
///
/// Returns an error if the workspace is missing or in the trash, or storage fails.
pub async fn search(
    database: &Database,
    workspace_id: &str,
    query: &str,
    limit: Option<u32>,
) -> Result<Vec<SearchResult>, SearchError> {
    let connection = connect(database).await?;
    if !exists(
        &connection,
        "SELECT EXISTS(SELECT 1 FROM workspaces WHERE id = ?1 AND deleted_at IS NULL)",
        [workspace_id],
    )
    .await?
    {
        return Err(SearchError::WorkspaceNotFound);
    }
    let terms = terms(query);
    if terms.is_empty() {
        return Ok(Vec::new());
    }

    let candidates = matching_entries(&connection, workspace_id, &terms).await?;
    if candidates.is_empty() {
        return Ok(Vec::new());
    }
    let items = active_items(&connection, workspace_id).await?;
    let phrase = terms.join(" ");
    let tags = tags(query);

    let mut ranked = Vec::new();
    for ((kind, id), parts) in candidates {
        let Some((title, folder_id)) = items.get(&(kind, id.clone())) else {
            continue;
        };
        if !tags
            .iter()
            .all(|tag| parts.iter().any(|(_, text)| has_tag(text, tag)))
        {
            continue;
        }
        let Some(score) = score(&terms, &phrase, &parts) else {
            continue;
        };
        let mut matches: Vec<SearchPart> = parts
            .into_iter()
            .filter(|(_, text)| terms.iter().any(|term| text.contains(term.as_str())))
            .map(|(part, _)| part)
            .collect();
        matches.sort_by_key(|part| !matches!(part, SearchPart::Title));
        ranked.push((
            score,
            normalize(title),
            SearchResult {
                kind,
                id,
                title: title.clone(),
                folder_id: folder_id.clone(),
                matches,
            },
        ));
    }
    ranked.sort_by(|left, right| {
        right
            .0
            .cmp(&left.0)
            .then_with(|| left.1.cmp(&right.1))
            .then_with(|| left.2.id.cmp(&right.2.id))
    });
    let limit = limit.unwrap_or(DEFAULT_RESULTS).clamp(1, MAX_RESULTS) as usize;
    Ok(ranked
        .into_iter()
        .take(limit)
        .map(|(_, _, result)| result)
        .collect())
}

type ItemKey = (SearchItemKind, String);

/// Reads every indexed part in the workspace that contains at least one term.
async fn matching_entries(
    connection: &Connection,
    workspace_id: &str,
    terms: &[String],
) -> turso::Result<HashMap<ItemKey, Vec<(SearchPart, String)>>> {
    let conditions = (0..terms.len())
        .map(|index| format!("text LIKE ?{} ESCAPE '\\'", index + 2))
        .collect::<Vec<_>>()
        .join(" OR ");
    let sql = format!(
        "SELECT item_kind, item_id, part, part_id, text FROM search_entries
         WHERE workspace_id = ?1 AND ({conditions})"
    );
    let mut values = vec![Value::Text(workspace_id.to_owned())];
    values.extend(
        terms
            .iter()
            .map(|term| Value::Text(format!("%{}%", escape_like(term)))),
    );
    let mut rows = connection.query(&sql, values).await?;
    let mut entries: HashMap<ItemKey, Vec<(SearchPart, String)>> = HashMap::new();
    while let Some(row) = rows.next().await? {
        let kind = match row.get::<String>(0)?.as_str() {
            "note" => SearchItemKind::Note,
            "canvas" => SearchItemKind::Canvas,
            _ => continue,
        };
        let Some(part) = SearchPart::from_columns(&row.get::<String>(2)?, row.get(3)?) else {
            continue;
        };
        entries
            .entry((kind, row.get(1)?))
            .or_default()
            .push((part, row.get(4)?));
    }
    Ok(entries)
}

/// Reads the title and folder of every active note and canvas in the workspace.
async fn active_items(
    connection: &Connection,
    workspace_id: &str,
) -> turso::Result<HashMap<ItemKey, (String, Option<String>)>> {
    let mut items = HashMap::new();
    for (kind, sql) in [
        (
            SearchItemKind::Note,
            "SELECT d.id, r.title, d.folder_id FROM active_documents d
             JOIN document_revisions r ON r.document_id = d.id AND r.revision = d.current_revision
             WHERE d.workspace_id = ?1",
        ),
        (
            SearchItemKind::Canvas,
            "SELECT c.id, r.title, c.folder_id FROM active_canvases c
             JOIN canvas_revisions r ON r.canvas_id = c.id AND r.revision = c.current_revision
             WHERE c.workspace_id = ?1",
        ),
    ] {
        let mut rows = connection.query(sql, [workspace_id]).await?;
        while let Some(row) = rows.next().await? {
            items.insert((kind, row.get(0)?), (row.get(1)?, row.get(2)?));
        }
    }
    Ok(items)
}

/// Scores an item, or returns `None` when a term appears in none of its parts.
fn score(terms: &[String], phrase: &str, parts: &[(SearchPart, String)]) -> Option<u32> {
    let mut total = 0;
    for term in terms {
        let best = parts
            .iter()
            .filter_map(|(part, text)| {
                let position = text.find(term.as_str())?;
                let factor = if starts_word(text, position) {
                    WORD_START_FACTOR
                } else {
                    1
                };
                Some(part.weight() * factor)
            })
            .max()?;
        total += best;
    }
    if let Some((_, title)) = parts.iter().find(|(part, _)| *part == SearchPart::Title) {
        let title = title.trim();
        if title == phrase {
            total += EXACT_TITLE_BONUS;
        } else if title.contains(phrase) {
            total += PHRASE_IN_TITLE_BONUS;
        }
    }
    Some(total)
}

fn starts_word(text: &str, position: usize) -> bool {
    text[..position]
        .chars()
        .next_back()
        .is_none_or(|character| !character.is_alphanumeric())
}

fn escape_like(term: &str) -> String {
    let mut escaped = String::with_capacity(term.len());
    for character in term.chars() {
        if matches!(character, '%' | '_' | '\\') {
            escaped.push('\\');
        }
        escaped.push(character);
    }
    escaped
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn normalizes_case_and_diacritics() {
        assert_eq!(normalize("Café ÑANDÚ Straße"), "cafe nandu straße");
        assert_eq!(normalize("ﬁle"), "file");
    }

    #[test]
    fn splits_queries_into_distinct_words() {
        assert_eq!(
            terms("  Roadmap, roadmap & Café-2027 "),
            ["roadmap", "cafe", "2027"]
        );
        assert!(terms(" -- ").is_empty());
        assert_eq!(terms(&"word ".repeat(40)).len(), 1);
        let many = (0..40).map(|index| format!("w{index}")).collect::<Vec<_>>();
        assert_eq!(terms(&many.join(" ")).len(), MAX_TERMS);
    }

    #[test]
    fn ranks_titles_and_word_starts_higher() {
        let terms = terms("plan");
        let title = [(SearchPart::Title, "plan".to_owned())];
        let inside_title = [(SearchPart::Title, "the airplane".to_owned())];
        let content = [(SearchPart::Content, "a plan".to_owned())];
        let score = |parts: &[(SearchPart, String)]| score(&terms, "plan", parts);
        assert!(score(&title) > score(&inside_title));
        assert!(score(&inside_title) > score(&content));
        assert_eq!(score(&[(SearchPart::Content, "nothing".to_owned())]), None);
    }

    #[test]
    fn matches_whole_and_nested_tags() {
        assert_eq!(tags("#Café notes # a#b"), ["#cafe"]);
        assert!(has_tag("about #cafe.", "#cafe"));
        assert!(has_tag("#cafe/beans", "#cafe"));
        assert!(!has_tag("#cafeteria", "#cafe"));
        assert!(!has_tag("page#cafe", "#cafe"));
    }

    #[test]
    fn escapes_like_wildcards() {
        assert_eq!(escape_like(r"50%_off\"), r"50\%\_off\\");
    }
}
