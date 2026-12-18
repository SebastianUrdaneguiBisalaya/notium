//! Workspace-local links, backlinks, and graph data derived from Markdown.

mod export;
mod import;
mod parse;
mod paths;

use std::collections::BTreeMap;

use serde::Serialize;
use specta::Type;
use turso::{Connection, Row, params, transaction::Transaction};

use notium_db::{Database, connect, exists};
use notium_documents::{DocumentError, write_revision};
use notium_workspaces::workspace_exists;

pub use export::{ExportTarget, Exporter, attachment_references};
pub use import::link_attachments;
use parse::parse;
pub use paths::Snapshot;
use paths::{Resolution, Resolver};

/// How an internal destination resolves in the active workspace.
#[derive(Debug, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub enum LinkStatus {
    /// The destination identifies a unique active note.
    Resolved,
    /// The destination has no active match.
    Unresolved,
    /// The destination matches more than one active note.
    Ambiguous,
}

/// An individual internal link in the current Markdown of a note.
#[derive(Debug, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct DocumentLink {
    /// The note containing the link.
    pub source_id: String,
    /// The destination note, when the link resolves uniquely.
    pub target_id: Option<String>,
    /// The link destination as parsed from the source Markdown.
    pub destination: String,
    /// Whether the source uses wikilink syntax.
    pub wikilink: bool,
    /// Resolution status in the active workspace.
    pub status: LinkStatus,
}

/// Incoming and outgoing internal links for an active note.
#[derive(Debug, Serialize, Type)]
pub struct DocumentLinks {
    /// Resolved links that point to this note.
    pub incoming: Vec<DocumentLink>,
    /// Internal links written in this note, including unresolved destinations.
    pub outgoing: Vec<DocumentLink>,
}

/// An active note in the workspace graph.
#[derive(Debug, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct GraphNode {
    /// Stable note identifier.
    pub id: String,
    /// Current note title.
    pub title: String,
    /// The containing folder, if any.
    pub folder_id: Option<String>,
}

/// A directed connection in the graph, deduplicated by note pair.
#[derive(Debug, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct GraphEdge {
    /// The note containing at least one matching link.
    pub source_id: String,
    /// The resolved destination note.
    pub target_id: String,
}

/// Active notes and their directed connections.
#[derive(Debug, Serialize, Type)]
pub struct WorkspaceGraph {
    /// All active notes, including notes with no connections.
    pub nodes: Vec<GraphNode>,
    /// Connections derived from uniquely resolved links.
    pub edges: Vec<GraphEdge>,
}

/// Reads backlinks and outgoing links for an active note.
///
/// # Errors
///
/// Returns an error if the note is unavailable or storage fails.
pub async fn document_links(
    database: &Database,
    workspace_id: &str,
    document_id: &str,
) -> Result<DocumentLinks, DocumentError> {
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
    let incoming = read_links(
        &transaction,
        "SELECT source_id, target_id, destination, is_wikilink, ambiguous
         FROM document_links WHERE workspace_id = ?1 AND target_id = ?2 ORDER BY source_id, position",
        workspace_id,
        document_id,
    ).await?;
    let outgoing = read_links(
        &transaction,
        "SELECT source_id, target_id, destination, is_wikilink, ambiguous
         FROM document_links WHERE workspace_id = ?1 AND source_id = ?2 ORDER BY position",
        workspace_id,
        document_id,
    )
    .await?;
    transaction.commit().await?;
    Ok(DocumentLinks { incoming, outgoing })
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
    {
        let mut rows = transaction
            .query(
                "SELECT d.id, r.title, d.folder_id FROM active_documents d
             JOIN document_revisions r ON r.document_id = d.id AND r.revision = d.current_revision
             WHERE d.workspace_id = ?1 ORDER BY d.id",
                [workspace_id],
            )
            .await?;
        while let Some(row) = rows.next().await? {
            nodes.push(GraphNode {
                id: row.get(0)?,
                title: row.get(1)?,
                folder_id: row.get(2)?,
            });
        }
    }
    let mut edges = Vec::new();
    {
        let mut rows = transaction
            .query(
                "SELECT DISTINCT source_id, target_id FROM document_links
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
    transaction.commit().await?;
    Ok(WorkspaceGraph { nodes, edges })
}

async fn read_links(
    connection: &Connection,
    sql: &str,
    workspace_id: &str,
    document_id: &str,
) -> turso::Result<Vec<DocumentLink>> {
    let mut result = Vec::new();
    let mut rows = connection
        .query(sql, params![workspace_id, document_id])
        .await?;
    while let Some(row) = rows.next().await? {
        result.push(link_from_row(&row)?);
    }
    Ok(result)
}

fn link_from_row(row: &Row) -> turso::Result<DocumentLink> {
    let target_id: Option<String> = row.get(1)?;
    let status = if target_id.is_some() {
        LinkStatus::Resolved
    } else if row.get::<i64>(4)? != 0 {
        LinkStatus::Ambiguous
    } else {
        LinkStatus::Unresolved
    };
    Ok(DocumentLink {
        source_id: row.get(0)?,
        target_id,
        destination: row.get(2)?,
        wikilink: row.get::<i64>(3)? != 0,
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
/// Call this before permanently deleting documents, then rebuild the index if
/// the workspace remains.
///
/// # Errors
///
/// Returns an error if storage fails.
pub async fn clear(transaction: &Transaction<'_>, workspace_id: &str) -> turso::Result<()> {
    transaction
        .execute(
            "DELETE FROM document_links WHERE workspace_id = ?1",
            [workspace_id],
        )
        .await?;
    Ok(())
}

/// Rebuilds the active link index for one workspace.
///
/// # Errors
///
/// Returns an error if reading or indexing the workspace fails.
pub async fn rebuild(transaction: &Transaction<'_>, workspace_id: &str) -> turso::Result<()> {
    let snapshot = Snapshot::load(transaction, workspace_id).await?;
    let resolver = Resolver::new(&snapshot);
    let sources = markdown_sources(transaction, workspace_id, true).await?;
    transaction
        .execute(
            "DELETE FROM document_links WHERE workspace_id = ?1",
            [workspace_id],
        )
        .await?;
    for (source, markdown) in sources {
        index_source(transaction, workspace_id, &source, &markdown, &resolver).await?;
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
    let snapshot = Snapshot::load(transaction, workspace_id).await?;
    transaction
        .execute("DELETE FROM document_links WHERE source_id = ?1", [source])
        .await?;
    index_source(
        transaction,
        workspace_id,
        source,
        markdown,
        &Resolver::new(&snapshot),
    )
    .await
}

async fn index_source(
    transaction: &Transaction<'_>,
    workspace_id: &str,
    source: &str,
    markdown: &str,
    resolver: &Resolver<'_>,
) -> turso::Result<()> {
    let mut statement = transaction
        .prepare(
            "INSERT INTO document_links
            (workspace_id, source_id, position, destination, is_wikilink, target_id, ambiguous)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
        )
        .await?;
    for (position, link) in parse(markdown, false).into_iter().enumerate() {
        let Some(resolution) = resolver.resolve(source, &link.destination, link.wikilink) else {
            continue;
        };
        let target = match resolution {
            Resolution::Found(id) => Some(id),
            _ => None,
        };
        statement
            .execute(params![
                workspace_id,
                source,
                position as i64,
                link.destination,
                link.wikilink,
                target,
                resolution == Resolution::Ambiguous,
            ])
            .await?;
    }
    Ok(())
}

/// Preserves links to a note before applying its new title in this transaction.
///
/// If edited Markdown is supplied, returns its rewritten form when needed.
///
/// # Errors
///
/// Returns an error if the surrounding workspace or affected revisions cannot be updated.
pub async fn rewrite_title(
    transaction: &Transaction<'_>,
    workspace_id: &str,
    source: &str,
    title: &str,
    markdown: Option<&str>,
) -> Result<Option<String>, DocumentError> {
    let before = Snapshot::load(transaction, workspace_id).await?;
    let mut after = before.clone();
    after.rename(source, title);
    rewrite_sources(transaction, workspace_id, &before, &after, Some(source)).await?;
    Ok(markdown.and_then(|markdown| {
        rewrite_markdown(
            markdown,
            source,
            &Resolver::new(&before),
            &Resolver::new(&after),
        )
    }))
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
) -> Result<(), DocumentError> {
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
) -> Result<(), DocumentError> {
    let old_resolver = Resolver::new(before);
    let new_resolver = Resolver::new(after);
    for (id, markdown) in markdown_sources(transaction, workspace_id, false).await? {
        if except == Some(id.as_str()) {
            continue;
        }
        if let Some(note) = after.notes.get(&id)
            && let Some(markdown) = rewrite_markdown(&markdown, &id, &old_resolver, &new_resolver)
        {
            write_revision(transaction, &id, note.revision, &note.title, &markdown).await?;
        }
    }
    Ok(())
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

async fn markdown_sources(
    connection: &Connection,
    workspace_id: &str,
    active_only: bool,
) -> turso::Result<Vec<(String, String)>> {
    let mut rows = connection
        .query(
            "SELECT d.id, r.markdown FROM documents d
         JOIN document_revisions r ON r.document_id = d.id AND r.revision = d.current_revision
         WHERE d.workspace_id = ?1 AND (NOT ?2 OR d.id IN
             (SELECT id FROM active_documents WHERE workspace_id = ?1))",
            params![workspace_id, active_only],
        )
        .await?;
    let mut sources = Vec::new();
    while let Some(row) = rows.next().await? {
        sources.push((row.get(0)?, row.get(1)?));
    }
    Ok(sources)
}
