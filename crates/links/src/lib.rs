//! Workspace-local links, backlinks, and graph data derived from Markdown.
//!
//! Links are written in notes and in the text cards of canvases, and they
//! point to notes or canvases. A note is named by its title, as in `[[Plan]]`
//! or `[Plan](Projects/Plan.md)`, and a canvas by its title with the
//! `.canvas` extension, as in `[[Board.canvas]]` or
//! `[Board](Projects/Board.canvas)`.

mod export;
mod import;
mod parse;
mod paths;
mod tags;

use std::{
    collections::{BTreeMap, BTreeSet},
    fmt,
};

use serde::Serialize;
use specta::Type;
use turso::{Connection, Row, params, transaction::Transaction};

use notium_canvases::{
    CanvasContent, CanvasError,
    content::{self, NodeContent},
    validate_content,
};
use notium_db::{Database, connect, exists};
use notium_documents::DocumentError;
use notium_workspaces::workspace_exists;

pub use export::{ExportTarget, Exporter, attachment_references};
pub use import::link_attachments;
use parse::parse;
pub use paths::Snapshot;
use paths::{Resolution, Resolver};

/// The kind of item that writes or receives links.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub enum LinkItemKind {
    /// A note, whose Markdown contains links.
    Note,
    /// A canvas, whose text cards contain links.
    Canvas,
}

impl LinkItemKind {
    fn column(self) -> &'static str {
        match self {
            Self::Note => "note",
            Self::Canvas => "canvas",
        }
    }

    fn from_column(value: &str) -> turso::Result<Self> {
        match value {
            "note" => Ok(Self::Note),
            "canvas" => Ok(Self::Canvas),
            other => Err(turso::Error::ConversionFailure(format!(
                "Unknown link item kind {other}"
            ))),
        }
    }
}

/// How an internal destination resolves in the active workspace.
#[derive(Debug, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub enum LinkStatus {
    /// The destination identifies a unique active note or canvas.
    Resolved,
    /// The destination has no active match.
    Unresolved,
    /// The destination matches more than one active note or canvas.
    Ambiguous,
}

/// An individual internal link in the current revision of a note or canvas.
#[derive(Debug, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ItemLink {
    /// Whether a note or a canvas contains the link.
    pub source_kind: LinkItemKind,
    /// The note or canvas containing the link.
    pub source_id: String,
    /// The text card containing the link, when the source is a canvas.
    pub node_id: Option<String>,
    /// Whether the destination is a note or a canvas, when the link resolves uniquely.
    pub target_kind: Option<LinkItemKind>,
    /// The destination note or canvas, when the link resolves uniquely.
    pub target_id: Option<String>,
    /// The link destination as parsed from the source Markdown.
    pub destination: String,
    /// Whether the source uses wikilink syntax.
    pub wikilink: bool,
    /// Resolution status in the active workspace.
    pub status: LinkStatus,
}

/// Incoming and outgoing internal links for an active note or canvas.
#[derive(Debug, Serialize, Type)]
pub struct ItemLinks {
    /// Resolved links in notes and canvases that point to this item.
    pub incoming: Vec<ItemLink>,
    /// Internal links written in this item, including unresolved destinations.
    pub outgoing: Vec<ItemLink>,
}

/// What a node of the workspace graph stands for.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub enum GraphNodeKind {
    /// A note.
    Note,
    /// A canvas.
    Canvas,
    /// A `#tag` used in notes or text cards.
    Tag,
    /// A stored file used in a note or canvas.
    Attachment,
}

/// A note, canvas, tag, or attachment in the workspace graph.
#[derive(Debug, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct GraphNode {
    /// The note, canvas, or attachment identifier, or `tag:` and the tag name
    /// in lowercase.
    pub id: String,
    /// What the node stands for.
    pub kind: GraphNodeKind,
    /// Current title, file name, or tag with its `#`.
    pub title: String,
    /// The containing folder, if any.
    pub folder_id: Option<String>,
}

/// A directed connection in the graph, deduplicated by source and target.
#[derive(Debug, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct GraphEdge {
    /// The note or canvas containing at least one matching link, tag, or file.
    pub source_id: String,
    /// The resolved destination note or canvas, or the tag or attachment used.
    pub target_id: String,
}

/// Active notes and canvases, the tags and files they use, and their connections.
#[derive(Debug, Serialize, Type)]
pub struct WorkspaceGraph {
    /// All active notes and canvases, including those with no connections, and
    /// the tags and attachments they use.
    pub nodes: Vec<GraphNode>,
    /// Connections derived from uniquely resolved links, tags, and files.
    pub edges: Vec<GraphEdge>,
}

/// A failure while preserving links in other notes and canvases.
#[derive(Debug)]
pub enum LinkError {
    /// Turso could not complete the operation.
    Database(turso::Error),
    /// A note revision could not be written.
    Document(DocumentError),
    /// A canvas revision could not be written.
    Canvas(CanvasError),
}

impl fmt::Display for LinkError {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::Database(error) => error.fmt(formatter),
            Self::Document(error) => error.fmt(formatter),
            Self::Canvas(error) => error.fmt(formatter),
        }
    }
}

impl std::error::Error for LinkError {}

impl From<turso::Error> for LinkError {
    fn from(error: turso::Error) -> Self {
        Self::Database(error)
    }
}

impl From<DocumentError> for LinkError {
    fn from(error: DocumentError) -> Self {
        Self::Document(error)
    }
}

impl From<CanvasError> for LinkError {
    fn from(error: CanvasError) -> Self {
        Self::Canvas(error)
    }
}

impl From<LinkError> for DocumentError {
    fn from(error: LinkError) -> Self {
        match error {
            LinkError::Document(error) => error,
            LinkError::Database(error) => error.into(),
            LinkError::Canvas(error) => Self::Database(error.to_string()),
        }
    }
}

impl From<LinkError> for CanvasError {
    fn from(error: LinkError) -> Self {
        match error {
            LinkError::Canvas(error) => error,
            LinkError::Database(error) => error.into(),
            LinkError::Document(error) => Self::Database(error.to_string()),
        }
    }
}

const LINK_COLUMNS: &str =
    "source_kind, source_id, node_id, target_kind, target_id, destination, is_wikilink, ambiguous";

/// Reads backlinks and outgoing links for an active note.
///
/// # Errors
///
/// Returns an error if the note is unavailable or storage fails.
pub async fn document_links(
    database: &Database,
    workspace_id: &str,
    document_id: &str,
) -> Result<ItemLinks, DocumentError> {
    let mut connection = connect(database).await?;
    let transaction = connection.transaction().await?;
    if !exists(
        &transaction,
        "SELECT EXISTS(SELECT 1 FROM active_documents WHERE workspace_id = ?1 AND id = ?2)",
        params![workspace_id, document_id],
    )
    .await?
    {
        return Err(DocumentError::DocumentNotFound);
    }
    let links = item_links(&transaction, workspace_id, document_id).await?;
    transaction.commit().await?;
    Ok(links)
}

/// Reads backlinks and the links in the text cards of an active canvas.
///
/// # Errors
///
/// Returns an error if the canvas is unavailable or storage fails.
pub async fn canvas_links(
    database: &Database,
    workspace_id: &str,
    canvas_id: &str,
) -> Result<ItemLinks, CanvasError> {
    let mut connection = connect(database).await?;
    let transaction = connection.transaction().await?;
    if !exists(
        &transaction,
        "SELECT EXISTS(SELECT 1 FROM active_canvases WHERE workspace_id = ?1 AND id = ?2)",
        params![workspace_id, canvas_id],
    )
    .await?
    {
        return Err(CanvasError::CanvasNotFound);
    }
    let links = item_links(&transaction, workspace_id, canvas_id).await?;
    transaction.commit().await?;
    Ok(links)
}

async fn item_links(
    connection: &Connection,
    workspace_id: &str,
    item_id: &str,
) -> turso::Result<ItemLinks> {
    let incoming = read_links(
        connection,
        &format!(
            "SELECT {LINK_COLUMNS} FROM links WHERE workspace_id = ?1 AND target_id = ?2
             ORDER BY source_id, position"
        ),
        workspace_id,
        item_id,
    )
    .await?;
    let outgoing = read_links(
        connection,
        &format!(
            "SELECT {LINK_COLUMNS} FROM links WHERE workspace_id = ?1 AND source_id = ?2
             ORDER BY position"
        ),
        workspace_id,
        item_id,
    )
    .await?;
    Ok(ItemLinks { incoming, outgoing })
}

/// Reads graph nodes and directed edges from one workspace snapshot.
///
/// # Errors
///
/// Returns an error if the workspace does not exist or storage fails.
pub async fn workspace_graph(
    database: &Database,
    workspace_id: &str,
) -> Result<WorkspaceGraph, DocumentError> {
    let mut connection = connect(database).await?;
    let transaction = connection.transaction().await?;
    if !workspace_exists(&transaction, workspace_id).await? {
        return Err(DocumentError::WorkspaceNotFound);
    }
    let mut nodes = Vec::new();
    let mut uses = Vec::new();
    for (kind, sql) in [
        (
            GraphNodeKind::Note,
            "SELECT d.id, r.title, d.folder_id, r.markdown FROM active_documents d
             JOIN document_revisions r ON r.document_id = d.id AND r.revision = d.current_revision
             WHERE d.workspace_id = ?1",
        ),
        (
            GraphNodeKind::Canvas,
            "SELECT c.id, r.title, c.folder_id, r.content FROM active_canvases c
             JOIN canvas_revisions r ON r.canvas_id = c.id AND r.revision = c.current_revision
             WHERE c.workspace_id = ?1",
        ),
    ] {
        let mut rows = transaction.query(sql, [workspace_id]).await?;
        while let Some(row) = rows.next().await? {
            let id: String = row.get(0)?;
            uses.push((id.clone(), used_by(kind, &row.get::<String>(3)?)?));
            nodes.push(GraphNode {
                id,
                kind,
                title: row.get(1)?,
                folder_id: row.get(2)?,
            });
        }
    }
    let mut edges = Vec::new();
    {
        let mut rows = transaction
            .query(
                "SELECT DISTINCT source_id, target_id FROM links
             WHERE workspace_id = ?1 AND target_id IS NOT NULL ORDER BY source_id, target_id",
                [workspace_id],
            )
            .await?;
        while let Some(row) = rows.next().await? {
            edges.push(GraphEdge {
                source_id: row.get(0)?,
                target_id: row.get(1)?,
            });
        }
    }
    let files = attachment_names(&transaction, workspace_id).await?;
    add_uses(&mut nodes, &mut edges, uses, &files);
    nodes.sort_by(|left, right| left.id.cmp(&right.id));
    transaction.commit().await?;
    Ok(WorkspaceGraph { nodes, edges })
}

/// The tags and attachments that one note or canvas uses.
#[derive(Default)]
struct Uses {
    tags: Vec<String>,
    attachments: Vec<String>,
}

fn used_by(kind: GraphNodeKind, stored: &str) -> Result<Uses, DocumentError> {
    let mut uses = Uses::default();
    let mut read = |markdown: &str| {
        uses.tags.extend(tags::tags(markdown));
        uses.attachments.extend(attachment_references(markdown));
    };
    if kind == GraphNodeKind::Note {
        read(stored);
        return Ok(uses);
    }
    let content =
        content::parse(stored).map_err(|error| DocumentError::Database(error.to_string()))?;
    let mut cards = Vec::new();
    for node in content.nodes {
        match node.content {
            NodeContent::Text { text } => read(&text),
            NodeContent::Attachment { attachment_id } => cards.push(attachment_id),
            _ => {}
        }
    }
    uses.attachments.extend(cards);
    Ok(uses)
}

async fn attachment_names(
    connection: &Connection,
    workspace_id: &str,
) -> turso::Result<BTreeMap<String, String>> {
    let mut rows = connection
        .query(
            "SELECT id, file_name FROM attachments
             WHERE workspace_id = ?1 AND deleted_at IS NULL",
            [workspace_id],
        )
        .await?;
    let mut names = BTreeMap::new();
    while let Some(row) = rows.next().await? {
        names.insert(row.get(0)?, row.get(1)?);
    }
    Ok(names)
}

/// Adds a node for every tag and stored attachment in use, and an edge to each
/// from every note or canvas that uses it.
fn add_uses(
    nodes: &mut Vec<GraphNode>,
    edges: &mut Vec<GraphEdge>,
    uses: Vec<(String, Uses)>,
    files: &BTreeMap<String, String>,
) {
    // Keyed by node ID, so tags that differ only in case share one node.
    let mut used: BTreeMap<String, (GraphNodeKind, String)> = BTreeMap::new();
    let mut connections = BTreeSet::new();
    for (source, found) in uses {
        for name in found.tags {
            let id = format!("tag:{}", name.to_lowercase());
            used.entry(id.clone())
                .or_insert_with(|| (GraphNodeKind::Tag, format!("#{name}")));
            connections.insert((source.clone(), id));
        }
        for id in found.attachments {
            let Some(name) = files.get(&id) else {
                continue;
            };
            used.insert(id.clone(), (GraphNodeKind::Attachment, name.clone()));
            connections.insert((source.clone(), id));
        }
    }
    nodes.extend(used.into_iter().map(|(id, (kind, title))| GraphNode {
        id,
        kind,
        title,
        folder_id: None,
    }));
    edges.extend(
        connections
            .into_iter()
            .map(|(source_id, target_id)| GraphEdge {
                source_id,
                target_id,
            }),
    );
}

async fn read_links(
    connection: &Connection,
    sql: &str,
    workspace_id: &str,
    item_id: &str,
) -> turso::Result<Vec<ItemLink>> {
    let mut result = Vec::new();
    let mut rows = connection
        .query(sql, params![workspace_id, item_id])
        .await?;
    while let Some(row) = rows.next().await? {
        result.push(link_from_row(&row)?);
    }
    Ok(result)
}

fn link_from_row(row: &Row) -> turso::Result<ItemLink> {
    let target_id: Option<String> = row.get(4)?;
    let status = if target_id.is_some() {
        LinkStatus::Resolved
    } else if row.get::<i64>(7)? != 0 {
        LinkStatus::Ambiguous
    } else {
        LinkStatus::Unresolved
    };
    Ok(ItemLink {
        source_kind: LinkItemKind::from_column(&row.get::<String>(0)?)?,
        source_id: row.get(1)?,
        node_id: row.get(2)?,
        target_kind: row
            .get::<Option<String>>(3)?
            .as_deref()
            .map(LinkItemKind::from_column)
            .transpose()?,
        target_id,
        destination: row.get(5)?,
        wikilink: row.get::<i64>(6)? != 0,
        status,
    })
}

/// Indexes existing workspaces inside the migration transaction.
///
/// # Errors
///
/// Returns an error if reading or indexing any workspace fails.
pub async fn backfill(transaction: &Transaction<'_>) -> turso::Result<()> {
    let mut workspaces = Vec::new();
    {
        let mut rows = transaction.query("SELECT id FROM workspaces", ()).await?;
        while let Some(row) = rows.next().await? {
            workspaces.push(row.get::<String>(0)?);
        }
    }
    for workspace_id in workspaces {
        rebuild(transaction, &workspace_id).await?;
    }
    Ok(())
}

/// Removes every link index entry of a workspace.
///
/// Call this before permanently deleting notes or canvases, then rebuild the
/// index if the workspace remains.
///
/// # Errors
///
/// Returns an error if storage fails.
pub async fn clear(transaction: &Transaction<'_>, workspace_id: &str) -> turso::Result<()> {
    transaction
        .execute("DELETE FROM links WHERE workspace_id = ?1", [workspace_id])
        .await?;
    Ok(())
}

/// Rebuilds the link index of the active notes and canvases in a workspace.
///
/// # Errors
///
/// Returns an error if reading or indexing the workspace fails.
pub async fn rebuild(transaction: &Transaction<'_>, workspace_id: &str) -> turso::Result<()> {
    let snapshot = Snapshot::load(transaction, workspace_id).await?;
    let resolver = Resolver::new(&snapshot);
    let sources = link_sources(transaction, workspace_id, true).await?;
    clear(transaction, workspace_id).await?;
    for source in &sources {
        index_source(transaction, workspace_id, source, &resolver).await?;
    }
    Ok(())
}

/// Replaces one active note's index entries after its Markdown changes.
///
/// # Errors
///
/// Returns an error if reading the workspace or indexing the note fails.
pub async fn refresh_source(
    transaction: &Transaction<'_>,
    workspace_id: &str,
    source: &str,
    markdown: &str,
) -> turso::Result<()> {
    refresh(
        transaction,
        workspace_id,
        &LinkSource {
            kind: LinkItemKind::Note,
            id: source.to_owned(),
            texts: vec![(None, markdown.to_owned())],
        },
    )
    .await
}

/// Replaces one active canvas's index entries after its text cards change.
///
/// # Errors
///
/// Returns an error if reading the workspace or indexing the canvas fails.
pub async fn refresh_canvas(
    transaction: &Transaction<'_>,
    workspace_id: &str,
    canvas_id: &str,
    content: &CanvasContent,
) -> turso::Result<()> {
    refresh(
        transaction,
        workspace_id,
        &LinkSource {
            kind: LinkItemKind::Canvas,
            id: canvas_id.to_owned(),
            texts: card_texts(content),
        },
    )
    .await
}

async fn refresh(
    transaction: &Transaction<'_>,
    workspace_id: &str,
    source: &LinkSource,
) -> turso::Result<()> {
    let snapshot = Snapshot::load(transaction, workspace_id).await?;
    transaction
        .execute(
            "DELETE FROM links WHERE source_id = ?1",
            [source.id.as_str()],
        )
        .await?;
    index_source(transaction, workspace_id, source, &Resolver::new(&snapshot)).await
}

/// A note or canvas and the Markdown it contains: a note's Markdown, or the
/// text of each text card with its node ID.
struct LinkSource {
    kind: LinkItemKind,
    id: String,
    texts: Vec<(Option<String>, String)>,
}

fn card_texts(content: &CanvasContent) -> Vec<(Option<String>, String)> {
    content
        .nodes
        .iter()
        .filter_map(|node| match &node.content {
            NodeContent::Text { text } => Some((Some(node.id.clone()), text.clone())),
            _ => None,
        })
        .collect()
}

async fn index_source(
    transaction: &Transaction<'_>,
    workspace_id: &str,
    source: &LinkSource,
    resolver: &Resolver<'_>,
) -> turso::Result<()> {
    let mut statement = transaction
        .prepare(
            "INSERT INTO links (workspace_id, source_kind, source_id, node_id, position,
                 destination, is_wikilink, target_kind, target_id, ambiguous)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)",
        )
        .await?;
    let mut position: i64 = 0;
    for (node_id, markdown) in &source.texts {
        for link in parse(markdown, false) {
            let index = position;
            position += 1;
            let Some(resolution) = resolver.resolve(&source.id, &link.destination, link.wikilink)
            else {
                continue;
            };
            let target = match resolution {
                Resolution::Found(id) => Some(id),
                _ => None,
            };
            let target_kind = target
                .and_then(|id| resolver.kind(id))
                .map(LinkItemKind::column);
            statement
                .execute(params![
                    workspace_id,
                    source.kind.column(),
                    source.id.as_str(),
                    node_id.as_deref(),
                    index,
                    link.destination,
                    link.wikilink,
                    target_kind,
                    target,
                    resolution == Resolution::Ambiguous,
                ])
                .await?;
        }
    }
    Ok(())
}

/// Preserves links to a note or canvas before applying its new title in
/// this transaction, appending revisions to the other notes and canvases
/// whose links change.
///
/// # Errors
///
/// Returns an error if the surrounding workspace or affected revisions cannot
/// be updated.
pub async fn rewrite_title(
    transaction: &Transaction<'_>,
    workspace_id: &str,
    item_id: &str,
    title: &str,
) -> Result<Renamed, LinkError> {
    let before = Snapshot::load(transaction, workspace_id).await?;
    let mut after = before.clone();
    after.rename(item_id, title);
    rewrite_sources(transaction, workspace_id, &before, &after, Some(item_id)).await?;
    Ok(Renamed { before, after })
}

/// The workspace before and after a rename, for preserving the renamed
/// item's own links.
pub struct Renamed {
    before: Snapshot,
    after: Snapshot,
}

impl Renamed {
    /// Returns the renamed note's Markdown with its links preserved, when they change.
    pub fn rewrite_markdown(&self, source: &str, markdown: &str) -> Option<String> {
        rewrite_markdown(
            markdown,
            source,
            &Resolver::new(&self.before),
            &Resolver::new(&self.after),
        )
    }

    /// Returns the renamed canvas's content with the links in its text cards
    /// preserved, when they change.
    pub fn rewrite_canvas(&self, source: &str, content: &CanvasContent) -> Option<CanvasContent> {
        rewrite_cards(
            content,
            source,
            &Resolver::new(&self.before),
            &Resolver::new(&self.after),
        )
    }
}

/// Preserves references after a move and rebuilds the workspace index.
///
/// # Errors
///
/// Returns an error if restoring references or rebuilding the index fails.
pub async fn reconcile_locations(
    transaction: &Transaction<'_>,
    workspace_id: &str,
    before: &Snapshot,
) -> Result<(), LinkError> {
    let after = Snapshot::load(transaction, workspace_id).await?;
    rewrite_sources(transaction, workspace_id, before, &after, None).await?;
    rebuild(transaction, workspace_id).await?;
    Ok(())
}

async fn rewrite_sources(
    transaction: &Transaction<'_>,
    workspace_id: &str,
    before: &Snapshot,
    after: &Snapshot,
    except: Option<&str>,
) -> Result<(), LinkError> {
    let old_resolver = Resolver::new(before);
    let new_resolver = Resolver::new(after);
    for source in link_sources(transaction, workspace_id, false).await? {
        if except == Some(source.id.as_str()) {
            continue;
        }
        let Some(item) = after.items.get(&source.id) else {
            continue;
        };
        match source.kind {
            LinkItemKind::Note => {
                let Some((_, markdown)) = source.texts.first() else {
                    continue;
                };
                if let Some(markdown) =
                    rewrite_markdown(markdown, &source.id, &old_resolver, &new_resolver)
                {
                    notium_documents::write_revision(
                        transaction,
                        &source.id,
                        item.revision,
                        &item.title,
                        &markdown,
                    )
                    .await?;
                }
            }
            LinkItemKind::Canvas => {
                let content = read_canvas_content(transaction, &source.id).await?;
                if let Some(content) =
                    rewrite_cards(&content, &source.id, &old_resolver, &new_resolver)
                {
                    let stored = validate_content(&content, Some(&source.id))?;
                    notium_canvases::write_revision(
                        transaction,
                        &source.id,
                        item.revision,
                        &item.title,
                        &stored,
                    )
                    .await?;
                }
            }
        }
    }
    Ok(())
}

fn rewrite_cards(
    content: &CanvasContent,
    source: &str,
    old_resolver: &Resolver<'_>,
    new_resolver: &Resolver<'_>,
) -> Option<CanvasContent> {
    let mut rewritten = content.clone();
    let mut changed = false;
    for node in &mut rewritten.nodes {
        if let NodeContent::Text { text } = &mut node.content
            && let Some(markdown) = rewrite_markdown(text, source, old_resolver, new_resolver)
        {
            *text = markdown;
            changed = true;
        }
    }
    changed.then_some(rewritten)
}

fn rewrite_markdown(
    markdown: &str,
    source: &str,
    old_resolver: &Resolver<'_>,
    new_resolver: &Resolver<'_>,
) -> Option<String> {
    let mut edits = BTreeMap::new();
    for link in parse(markdown, true) {
        if let Some(Resolution::Found(target)) =
            old_resolver.resolve(source, &link.destination, link.wikilink)
            && new_resolver.resolve(source, &link.destination, link.wikilink)
                != Some(Resolution::Found(target))
            && let Some(replacement) = new_resolver.replacement(source, &link, target)
            && let Some(range) = link.source_range
        {
            edits.insert(range.start, (range.end, replacement));
        }
    }
    if edits.is_empty() {
        return None;
    }
    let mut rewritten = markdown.to_owned();
    for (start, (end, replacement)) in edits.into_iter().rev() {
        rewritten.replace_range(start..end, &replacement);
    }
    Some(rewritten)
}

async fn read_canvas_content(
    connection: &Connection,
    canvas_id: &str,
) -> turso::Result<CanvasContent> {
    let json: String = connection
        .prepare(
            "SELECT r.content FROM canvases c
             JOIN canvas_revisions r ON r.canvas_id = c.id AND r.revision = c.current_revision
             WHERE c.id = ?1",
        )
        .await?
        .query_row([canvas_id])
        .await?
        .get(0)?;
    parse_content(&json)
}

fn parse_content(json: &str) -> turso::Result<CanvasContent> {
    content::parse(json).map_err(|error| {
        turso::Error::ConversionFailure(format!("Stored canvas content is invalid: {error}"))
    })
}

/// Lists the notes and canvases of a workspace with the Markdown they contain.
async fn link_sources(
    connection: &Connection,
    workspace_id: &str,
    active_only: bool,
) -> turso::Result<Vec<LinkSource>> {
    let mut sources = Vec::new();
    {
        let mut rows = connection
            .query(
                "SELECT d.id, r.markdown FROM documents d
             JOIN document_revisions r ON r.document_id = d.id AND r.revision = d.current_revision
             WHERE d.workspace_id = ?1 AND (NOT ?2 OR d.id IN
                 (SELECT id FROM active_documents WHERE workspace_id = ?1))",
                params![workspace_id, active_only],
            )
            .await?;
        while let Some(row) = rows.next().await? {
            sources.push(LinkSource {
                kind: LinkItemKind::Note,
                id: row.get(0)?,
                texts: vec![(None, row.get(1)?)],
            });
        }
    }
    let mut rows = connection
        .query(
            "SELECT c.id, r.content FROM canvases c
             JOIN canvas_revisions r ON r.canvas_id = c.id AND r.revision = c.current_revision
             WHERE c.workspace_id = ?1 AND (NOT ?2 OR c.id IN
                 (SELECT id FROM active_canvases WHERE workspace_id = ?1))",
            params![workspace_id, active_only],
        )
        .await?;
    while let Some(row) = rows.next().await? {
        let content = parse_content(&row.get::<String>(1)?)?;
        sources.push(LinkSource {
            kind: LinkItemKind::Canvas,
            id: row.get(0)?,
            texts: card_texts(&content),
        });
    }
    Ok(sources)
}
