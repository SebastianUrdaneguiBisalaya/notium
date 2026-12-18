//! Queries for immutable canvas revisions.

use serde::Serialize;
use specta::Type;
use turso::{Connection, Row, params};

use notium_db::{Database, connect, exists};

use super::{CanvasContent, CanvasError, Result, parse_content};

/// Metadata for one saved canvas revision.
#[derive(Debug, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct CanvasRevisionSummary {
    /// The revision number within the canvas.
    pub revision: i32,
    /// Title captured in this revision.
    pub title: String,
    /// UTC timestamp when the revision was recorded.
    pub saved_at: String,
}

impl CanvasRevisionSummary {
    fn from_row(row: &Row) -> turso::Result<Self> {
        Ok(Self {
            revision: row.get(0)?,
            title: row.get(1)?,
            saved_at: row.get(2)?,
        })
    }
}

/// A revision with its nodes and edges.
#[derive(Debug, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct CanvasRevision {
    /// Metadata identifying the revision.
    pub summary: CanvasRevisionSummary,
    /// Nodes and edges stored in the revision.
    pub content: CanvasContent,
}

/// Lists a canvas's saved revisions, newest first.
///
/// # Errors
///
/// Returns an error if the canvas is missing from the workspace or storage fails.
pub async fn list(
    database: &Database,
    workspace_id: &str,
    canvas_id: &str,
) -> Result<Vec<CanvasRevisionSummary>> {
    let connection = connect(database).await?;
    require_canvas(&connection, workspace_id, canvas_id).await?;
    let mut rows = connection
        .query(
            "SELECT revision, title, saved_at FROM canvas_revisions
             WHERE canvas_id = ?1 ORDER BY revision DESC",
            [canvas_id],
        )
        .await?;
    let mut revisions = Vec::new();
    while let Some(row) = rows.next().await? {
        revisions.push(CanvasRevisionSummary::from_row(&row)?);
    }
    Ok(revisions)
}

/// Reads an exact snapshot from a canvas's history.
///
/// # Errors
///
/// Returns an error if the canvas or revision is missing or storage fails.
pub async fn get(
    database: &Database,
    workspace_id: &str,
    canvas_id: &str,
    revision: i32,
) -> Result<CanvasRevision> {
    let connection = connect(database).await?;
    require_canvas(&connection, workspace_id, canvas_id).await?;
    read_revision(&connection, canvas_id, revision).await
}

/// Reads a revision for a canvas whose ownership the caller has validated.
///
/// # Errors
///
/// Returns an error if the revision does not exist, its content cannot be
/// read, or storage fails.
pub async fn read_revision(
    connection: &Connection,
    canvas_id: &str,
    revision: i32,
) -> Result<CanvasRevision> {
    let mut rows = connection
        .query(
            "SELECT revision, title, saved_at, content FROM canvas_revisions
             WHERE canvas_id = ?1 AND revision = ?2",
            params![canvas_id, revision],
        )
        .await?;
    let row = rows.next().await?.ok_or(CanvasError::RevisionNotFound)?;
    Ok(CanvasRevision {
        summary: CanvasRevisionSummary::from_row(&row)?,
        content: parse_content(&row.get::<String>(3)?)?,
    })
}

async fn require_canvas(
    connection: &Connection,
    workspace_id: &str,
    canvas_id: &str,
) -> Result<()> {
    if !exists(
        connection,
        "SELECT EXISTS(SELECT 1 FROM canvases WHERE id = ?1 AND workspace_id = ?2)",
        params![canvas_id, workspace_id],
    )
    .await?
    {
        return Err(CanvasError::CanvasNotFound);
    }
    Ok(())
}
