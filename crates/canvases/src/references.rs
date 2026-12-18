//! The index of notes, attachments, and canvases that canvases reference.
//!
//! Each node that shows a note, an attachment, or another canvas, and each
//! group with a background attachment, has one row for the current revision.
//! Listing queries join the active views, so trashed canvases need no index
//! changes, and a reference to a target that is gone stays in the index and
//! is reported as unavailable.

use serde::{Deserialize, Serialize};
use specta::Type;
use turso::{Connection, params};

use notium_db::{Database, connect};
use notium_workspaces::workspace_exists;

use super::{CanvasContent, CanvasError, CanvasSummary, Result, content::NodeContent};

/// An item that a canvas node can reference.
#[derive(Clone, Debug, PartialEq, Eq, Deserialize, Serialize, Type)]
#[serde(tag = "kind", content = "id", rename_all = "camelCase")]
pub enum CanvasTarget {
    /// A note, by ID.
    Note(String),
    /// An attachment, by ID, shown in a node or as a group background.
    Attachment(String),
    /// Another canvas, by ID.
    Canvas(String),
}

impl CanvasTarget {
    fn columns(&self) -> (&'static str, &str) {
        match self {
            Self::Note(id) => ("note", id),
            Self::Attachment(id) => ("attachment", id),
            Self::Canvas(id) => ("canvas", id),
        }
    }
}

/// Lists the target of every node in the content that references an item.
pub fn targets(content: &CanvasContent) -> Vec<(&str, CanvasTarget)> {
    content
        .nodes
        .iter()
        .filter_map(|node| {
            let target = match &node.content {
                NodeContent::Note { note_id, .. } => CanvasTarget::Note(note_id.clone()),
                NodeContent::Attachment { attachment_id } => {
                    CanvasTarget::Attachment(attachment_id.clone())
                }
                NodeContent::Canvas { canvas_id } => CanvasTarget::Canvas(canvas_id.clone()),
                NodeContent::Group {
                    background: Some(attachment_id),
                    ..
                } => CanvasTarget::Attachment(attachment_id.clone()),
                NodeContent::Text { .. }
                | NodeContent::Link { .. }
                | NodeContent::Group { .. }
                | NodeContent::FreeText { .. }
                | NodeContent::Shape { .. }
                | NodeContent::Arrow { .. } => {
                    return None;
                }
            };
            Some((node.id.as_str(), target))
        })
        .collect()
}

/// Replaces the indexed references of a canvas within the caller's transaction.
pub(crate) async fn replace(
    connection: &Connection,
    canvas_id: &str,
    content: &CanvasContent,
) -> turso::Result<()> {
    remove(connection, canvas_id).await?;
    for (node_id, target) in targets(content) {
        let (kind, target_id) = target.columns();
        connection
            .execute(
                "INSERT INTO canvas_references (canvas_id, node_id, target_kind, target_id)
                 VALUES (?1, ?2, ?3, ?4)",
                params![canvas_id, node_id, kind, target_id],
            )
            .await?;
    }
    Ok(())
}

/// Removes the indexed references of a canvas within the caller's transaction.
pub(crate) async fn remove(connection: &Connection, canvas_id: &str) -> turso::Result<()> {
    connection
        .execute(
            "DELETE FROM canvas_references WHERE canvas_id = ?1",
            [canvas_id],
        )
        .await?;
    Ok(())
}

/// Lists the nodes of a canvas whose target is unavailable, in node ID order.
///
/// A note or canvas is unavailable when it is not active in the canvas's
/// workspace. An attachment is unavailable when it no longer exists in the
/// workspace: an attachment in the trash can still be opened through the
/// canvases that reference it.
pub(crate) async fn unavailable_nodes(
    connection: &Connection,
    workspace_id: &str,
    canvas_id: &str,
) -> turso::Result<Vec<String>> {
    let mut rows = connection
        .query(
            "SELECT r.node_id FROM canvas_references r
             WHERE r.canvas_id = ?2 AND NOT (
                 (r.target_kind = 'note' AND EXISTS(
                     SELECT 1 FROM active_documents d WHERE d.workspace_id = ?1 AND d.id = r.target_id
                 )) OR
                 (r.target_kind = 'attachment' AND EXISTS(
                     SELECT 1 FROM attachments a WHERE a.workspace_id = ?1 AND a.id = r.target_id
                 )) OR
                 (r.target_kind = 'canvas' AND EXISTS(
                     SELECT 1 FROM active_canvases c WHERE c.workspace_id = ?1 AND c.id = r.target_id
                 ))
             )
             ORDER BY r.node_id",
            params![workspace_id, canvas_id],
        )
        .await?;
    let mut nodes = Vec::new();
    while let Some(row) = rows.next().await? {
        nodes.push(row.get::<String>(0)?);
    }
    Ok(nodes)
}

/// Lists the active canvases in a workspace whose current revision references
/// an item, ordered by title.
///
/// # Errors
///
/// Returns an error if the workspace does not exist or storage fails.
pub async fn referencing(
    database: &Database,
    workspace_id: &str,
    target: &CanvasTarget,
) -> Result<Vec<CanvasSummary>> {
    let connection = connect(database).await?;
    if !workspace_exists(&connection, workspace_id).await? {
        return Err(CanvasError::WorkspaceNotFound);
    }
    let (kind, target_id) = target.columns();
    let mut rows = connection
        .query(
            "SELECT c.id, c.workspace_id, c.folder_id, r.title, r.revision,
                 (SELECT f.saved_at FROM canvas_revisions f WHERE f.canvas_id = c.id ORDER BY f.revision LIMIT 1),
                 r.saved_at, c.deleted_at
             FROM active_canvases c
             JOIN canvas_revisions r ON r.canvas_id = c.id AND r.revision = c.current_revision
             WHERE c.workspace_id = ?1 AND EXISTS(
                 SELECT 1 FROM canvas_references x
                 WHERE x.canvas_id = c.id AND x.target_kind = ?2 AND x.target_id = ?3
             )
             ORDER BY r.title, c.id",
            params![workspace_id, kind, target_id],
        )
        .await?;
    let mut canvases = Vec::new();
    while let Some(row) = rows.next().await? {
        canvases.push(CanvasSummary::from_row(&row)?);
    }
    Ok(canvases)
}
