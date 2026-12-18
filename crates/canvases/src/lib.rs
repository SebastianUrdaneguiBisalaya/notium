//! Canvases of connected nodes and their immutable title and content revisions.

pub mod content;
pub mod history;
pub mod json_canvas;
pub mod references;

use serde::{Deserialize, Serialize};
use specta::Type;
use turso::{Connection, Row, params, transaction::Transaction};
use uuid::Uuid;

use notium_db::{Database, connect};
use notium_search::{SearchItemKind, SearchPart};
use notium_workspaces::{LibraryView, location_is_active, workspace_exists};

pub use content::CanvasContent;
use content::NodeContent;

/// The smallest stored viewport zoom, in percent.
pub const MIN_ZOOM_PERCENT: u32 = 1;
/// The largest stored viewport zoom, in percent.
pub const MAX_ZOOM_PERCENT: u32 = 10_000;

/// The current metadata for a canvas in the library or trash.
#[derive(Clone, Debug, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct CanvasSummary {
    /// Stable canvas identifier.
    pub id: String,
    /// The workspace that owns the canvas.
    pub workspace_id: String,
    /// The containing folder, or no folder at the workspace root.
    pub folder_id: Option<String>,
    /// Title recorded in the current revision.
    pub title: String,
    /// The current revision number, starting at one.
    pub revision: i32,
    /// ISO 8601 UTC timestamp of the first revision.
    pub created_at: String,
    /// ISO 8601 UTC timestamp of the current revision.
    pub saved_at: String,
    /// ISO 8601 UTC timestamp of an explicit deletion, if any.
    pub deleted_at: Option<String>,
}

impl CanvasSummary {
    fn from_row(row: &Row) -> turso::Result<Self> {
        Ok(Self {
            id: row.get(0)?,
            workspace_id: row.get(1)?,
            folder_id: row.get(2)?,
            title: row.get(3)?,
            revision: row.get(4)?,
            created_at: row.get(5)?,
            saved_at: row.get(6)?,
            deleted_at: row.get(7)?,
        })
    }
}

/// The part of a canvas that was last shown, saved without creating revisions.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Deserialize, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct Viewport {
    /// Horizontal pan, in canvas pixels.
    pub x: i32,
    /// Vertical pan, in canvas pixels.
    pub y: i32,
    /// Zoom level in percent, where 100 shows the canvas at its actual size.
    pub zoom_percent: u32,
}

/// The current canvas metadata, content, and last viewport.
#[derive(Clone, Debug, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct Canvas {
    /// Metadata for the current revision and location.
    pub summary: CanvasSummary,
    /// Nodes and edges stored in the current revision.
    pub content: CanvasContent,
    /// The last saved viewport, if any.
    pub viewport: Option<Viewport>,
    /// Nodes whose referenced note, attachment, or canvas is missing or not
    /// active in the workspace, in node ID order.
    pub unavailable_node_ids: Vec<String>,
}

/// A failure from a canvas operation.
#[derive(Clone, Debug, thiserror::Error, Serialize, Type)]
#[serde(tag = "code", content = "detail", rename_all = "camelCase")]
pub enum CanvasError {
    /// The title is empty after trimming.
    #[error("Title must not be empty")]
    InvalidTitle,
    /// The nodes or edges are inconsistent or too large.
    #[error("Canvas content is invalid: {0}")]
    InvalidContent(String),
    /// The viewport zoom is outside the supported range.
    #[error("Viewport zoom must be between 1 and 10000 percent")]
    InvalidViewport,
    /// The requested workspace does not exist.
    #[error("Workspace not found")]
    WorkspaceNotFound,
    /// The canvas is missing or unavailable for the operation.
    #[error("Canvas not found in the workspace")]
    CanvasNotFound,
    /// The requested revision does not belong to the canvas.
    #[error("Canvas revision not found")]
    RevisionNotFound,
    /// The workspace root or target folder is unavailable.
    #[error("Canvas location is not active in the workspace")]
    LocationUnavailable,
    /// The canvas was revised since the caller loaded it.
    #[error("Canvas has changed. The current revision is {0}")]
    RevisionConflict(i32),
    /// The node is missing from the canvas or is not a text card.
    #[error("Text card not found in the canvas")]
    CardNotFound,
    /// The revision number can no longer be incremented.
    #[error("Canvas revision limit reached")]
    RevisionLimitReached,
    /// The canvas must be in the trash before it can be permanently deleted.
    #[error("Only items in the trash can be permanently deleted")]
    NotInTrash,
    /// The file to import is not a UTF-8 JSON Canvas file with a `.canvas` extension.
    #[error("Only UTF-8 JSON Canvas files with a .canvas extension can be imported")]
    UnsupportedImport,
    /// The file to import cannot be read.
    #[error("Source file is unavailable: {0}")]
    SourceUnavailable(String),
    /// A queued save ended before it could report a result.
    #[error("Queued canvas save was interrupted")]
    SaveInterrupted,
    /// Turso could not complete the operation.
    #[error("Database operation failed: {0}")]
    Database(String),
}

impl From<turso::Error> for CanvasError {
    fn from(error: turso::Error) -> Self {
        Self::Database(error.to_string())
    }
}

type Result<T> = std::result::Result<T, CanvasError>;

/// Creates a canvas and records its initial title and content revision.
///
/// # Errors
///
/// Returns an error if the title or content is invalid, the location is
/// unavailable, or storage fails.
pub async fn create(
    transaction: &Transaction<'_>,
    workspace_id: &str,
    folder_id: Option<&str>,
    title: &str,
    content: &CanvasContent,
) -> Result<Canvas> {
    let id = Uuid::new_v4().to_string();
    create_with_id(transaction, &id, workspace_id, folder_id, title, content).await
}

/// Creates a canvas with an ID chosen in advance, such as when canvases that
/// are created together refer to each other.
///
/// # Errors
///
/// Returns an error if the title or content is invalid, the content shows the
/// canvas itself, the location is unavailable, or storage fails.
pub async fn create_with_id(
    transaction: &Transaction<'_>,
    id: &str,
    workspace_id: &str,
    folder_id: Option<&str>,
    title: &str,
    content: &CanvasContent,
) -> Result<Canvas> {
    let title = validate_title(title)?;
    let content = validate_content(content, Some(id))?;
    require_active_location(transaction, workspace_id, folder_id).await?;

    transaction
        .execute(
            "INSERT INTO canvases (id, workspace_id, folder_id, current_revision)
             VALUES (?1, ?2, ?3, 1)",
            params![id, workspace_id, folder_id],
        )
        .await?;
    insert_revision(transaction, id, 1, title, &content).await?;
    read_active(transaction, workspace_id, id).await
}

/// Lists canvas metadata in the active workspace or its explicit trash.
///
/// # Errors
///
/// Returns an error if the workspace does not exist or storage fails.
pub async fn list(
    database: &Database,
    workspace_id: &str,
    view: LibraryView,
) -> Result<Vec<CanvasSummary>> {
    let connection = connect(database).await?;
    if !workspace_exists(&connection, workspace_id).await? {
        return Err(CanvasError::WorkspaceNotFound);
    }
    let mut rows = connection
        .query(
            "SELECT c.id, c.workspace_id, c.folder_id, r.title, r.revision,
                 (SELECT f.saved_at FROM canvas_revisions f WHERE f.canvas_id = c.id ORDER BY f.revision LIMIT 1),
                 r.saved_at, c.deleted_at
             FROM canvases c
             JOIN canvas_revisions r ON r.canvas_id = c.id AND r.revision = c.current_revision
             WHERE c.workspace_id = ?1 AND (
                 (?2 AND c.deleted_at IS NOT NULL) OR
                 (NOT ?2 AND c.id IN (SELECT id FROM active_canvases WHERE workspace_id = ?1))
             )
             ORDER BY r.title, c.id",
            params![workspace_id, matches!(view, LibraryView::Trash)],
        )
        .await?;
    let mut canvases = Vec::new();
    while let Some(row) = rows.next().await? {
        canvases.push(CanvasSummary::from_row(&row)?);
    }
    Ok(canvases)
}

/// Reads an active canvas's current title, content, and viewport.
///
/// # Errors
///
/// Returns an error if the canvas is unavailable in the workspace or
/// storage fails.
pub async fn get(database: &Database, workspace_id: &str, canvas_id: &str) -> Result<Canvas> {
    read_active(&connect(database).await?, workspace_id, canvas_id).await
}

/// Reads the current revision of an active canvas using an open connection.
///
/// # Errors
///
/// Returns an error if the canvas is unavailable, its stored content cannot
/// be read, or storage fails.
pub async fn read_active(
    connection: &Connection,
    workspace_id: &str,
    canvas_id: &str,
) -> Result<Canvas> {
    let mut rows = connection
        .query(
            "SELECT a.id, a.workspace_id, a.folder_id, r.title, r.revision,
                 (SELECT f.saved_at FROM canvas_revisions f WHERE f.canvas_id = a.id ORDER BY f.revision LIMIT 1),
                 r.saved_at, a.deleted_at, r.content,
                 c.viewport_x, c.viewport_y, c.viewport_zoom_percent
             FROM active_canvases a
             JOIN canvases c ON c.id = a.id
             JOIN canvas_revisions r ON r.canvas_id = a.id AND r.revision = a.current_revision
             WHERE a.workspace_id = ?1 AND a.id = ?2",
            params![workspace_id, canvas_id],
        )
        .await?;
    let row = rows.next().await?.ok_or(CanvasError::CanvasNotFound)?;
    let viewport = match (
        row.get::<Option<i32>>(9)?,
        row.get::<Option<i32>>(10)?,
        row.get::<Option<i64>>(11)?
            .and_then(|zoom| u32::try_from(zoom).ok()),
    ) {
        (Some(x), Some(y), Some(zoom_percent)) => Some(Viewport { x, y, zoom_percent }),
        _ => None,
    };
    let summary = CanvasSummary::from_row(&row)?;
    let content = parse_content(&row.get::<String>(8)?)?;
    drop(rows);
    Ok(Canvas {
        unavailable_node_ids: references::unavailable_nodes(connection, workspace_id, canvas_id)
            .await?,
        summary,
        content,
        viewport,
    })
}

/// Moves an active canvas within its workspace.
///
/// # Errors
///
/// Returns an error if the canvas or destination is unavailable or storage fails.
pub async fn move_to(
    transaction: &Transaction<'_>,
    workspace_id: &str,
    canvas_id: &str,
    folder_id: Option<&str>,
) -> Result<()> {
    require_active_location(transaction, workspace_id, folder_id).await?;
    let changed = transaction
        .execute(
            "UPDATE canvases SET folder_id = ?3 WHERE workspace_id = ?1 AND id = ?2
             AND EXISTS(SELECT 1 FROM active_canvases WHERE workspace_id = ?1 AND id = ?2)",
            params![workspace_id, canvas_id, folder_id],
        )
        .await?;
    require_canvas_update(changed)
}

/// Saves the viewport of an active canvas without creating a revision.
///
/// # Errors
///
/// Returns an error if the zoom is out of range, the canvas is unavailable,
/// or storage fails.
pub async fn set_viewport(
    database: &Database,
    workspace_id: &str,
    canvas_id: &str,
    viewport: Viewport,
) -> Result<()> {
    if !(MIN_ZOOM_PERCENT..=MAX_ZOOM_PERCENT).contains(&viewport.zoom_percent) {
        return Err(CanvasError::InvalidViewport);
    }
    let connection = connect(database).await?;
    let changed = connection
        .execute(
            "UPDATE canvases SET viewport_x = ?3, viewport_y = ?4, viewport_zoom_percent = ?5
             WHERE workspace_id = ?1 AND id = ?2
             AND EXISTS(SELECT 1 FROM active_canvases WHERE workspace_id = ?1 AND id = ?2)",
            params![
                workspace_id,
                canvas_id,
                viewport.x,
                viewport.y,
                i64::from(viewport.zoom_percent)
            ],
        )
        .await?;
    require_canvas_update(changed)
}

/// Moves an active canvas to the trash and preserves its revision history.
///
/// # Errors
///
/// Returns an error if the canvas is missing or hidden by its location,
/// or storage fails.
pub async fn delete(
    transaction: &Transaction<'_>,
    workspace_id: &str,
    canvas_id: &str,
) -> Result<()> {
    let changed = transaction
        .execute(
            "UPDATE canvases SET deleted_at = COALESCE(deleted_at, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
             WHERE workspace_id = ?1 AND id = ?2 AND (
                 deleted_at IS NOT NULL OR
                 EXISTS(SELECT 1 FROM active_canvases WHERE workspace_id = ?1 AND id = ?2)
             )",
            params![workspace_id, canvas_id],
        )
        .await?;
    require_canvas_update(changed)
}

/// Restores a canvas to its existing location without changing its revision.
///
/// # Errors
///
/// Returns an error if the canvas is missing, its location must be restored
/// first, or storage fails.
pub async fn restore(
    transaction: &Transaction<'_>,
    workspace_id: &str,
    canvas_id: &str,
) -> Result<()> {
    let folder_id = {
        let mut rows = transaction
            .query(
                "SELECT folder_id FROM canvases WHERE workspace_id = ?1 AND id = ?2",
                params![workspace_id, canvas_id],
            )
            .await?;
        rows.next()
            .await?
            .ok_or(CanvasError::CanvasNotFound)?
            .get::<Option<String>>(0)?
    };
    require_active_location(transaction, workspace_id, folder_id.as_deref()).await?;
    transaction
        .execute(
            "UPDATE canvases SET deleted_at = NULL WHERE workspace_id = ?1 AND id = ?2",
            params![workspace_id, canvas_id],
        )
        .await?;
    Ok(())
}

/// Checks that a canvas is itself in the trash.
///
/// # Errors
///
/// Returns an error if the canvas is missing or not in the trash, or
/// storage fails.
pub async fn require_trashed(
    connection: &Connection,
    workspace_id: &str,
    canvas_id: &str,
) -> Result<()> {
    let mut rows = connection
        .query(
            "SELECT deleted_at IS NOT NULL FROM canvases WHERE workspace_id = ?1 AND id = ?2",
            params![workspace_id, canvas_id],
        )
        .await?;
    let row = rows.next().await?.ok_or(CanvasError::CanvasNotFound)?;
    if row.get::<i64>(0)? == 0 {
        return Err(CanvasError::NotInTrash);
    }
    Ok(())
}

/// Lists every canvas in a workspace, or in one of its folders, in any state.
///
/// # Errors
///
/// Returns an error if storage fails.
pub async fn ids(
    connection: &Connection,
    workspace_id: &str,
    folder_id: Option<&str>,
) -> turso::Result<Vec<String>> {
    let mut rows = connection
        .query(
            "SELECT id FROM canvases WHERE workspace_id = ?1 AND (?2 IS NULL OR folder_id = ?2)",
            params![workspace_id, folder_id],
        )
        .await?;
    let mut ids = Vec::new();
    while let Some(row) = rows.next().await? {
        ids.push(row.get::<String>(0)?);
    }
    Ok(ids)
}

/// Permanently deletes canvases, all of their revisions, and their search and
/// reference index entries.
///
/// # Errors
///
/// Returns an error if storage fails.
pub async fn purge(
    transaction: &Transaction<'_>,
    workspace_id: &str,
    canvas_ids: &[String],
) -> turso::Result<()> {
    notium_search::remove(transaction, SearchItemKind::Canvas, canvas_ids).await?;
    for canvas_id in canvas_ids {
        references::remove(transaction, canvas_id).await?;
        transaction
            .execute(
                "DELETE FROM canvas_revisions WHERE canvas_id = ?1
                 AND canvas_id IN (SELECT id FROM canvases WHERE workspace_id = ?2)",
                params![canvas_id.as_str(), workspace_id],
            )
            .await?;
        transaction
            .execute(
                "DELETE FROM canvases WHERE workspace_id = ?1 AND id = ?2",
                params![workspace_id, canvas_id.as_str()],
            )
            .await?;
    }
    Ok(())
}

/// Appends a snapshot and advances the canvas pointer within a write transaction.
///
/// The caller must read and validate the current revision in the same
/// transaction.
///
/// # Errors
///
/// Returns an error if the revision limit is reached or storage fails.
pub async fn write_revision(
    transaction: &Transaction<'_>,
    canvas_id: &str,
    current_revision: i32,
    title: &str,
    content: &ValidatedContent<'_>,
) -> Result<()> {
    let revision = current_revision
        .checked_add(1)
        .ok_or(CanvasError::RevisionLimitReached)?;
    transaction
        .execute(
            "UPDATE canvases SET current_revision = ?2 WHERE id = ?1",
            params![canvas_id, revision],
        )
        .await?;
    insert_revision(transaction, canvas_id, revision, title, content).await?;
    Ok(())
}

/// Checks that a caller's revision matches the current revision.
///
/// # Errors
///
/// Returns a conflict containing the current revision when the numbers differ.
pub fn require_current_revision(current: i32, expected: i32) -> Result<()> {
    if current != expected {
        return Err(CanvasError::RevisionConflict(current));
    }
    Ok(())
}

/// Trims a valid canvas title.
///
/// # Errors
///
/// Returns an error if the trimmed title is empty.
pub fn validate_title(title: &str) -> Result<&str> {
    let title = title.trim();
    if title.is_empty() {
        return Err(CanvasError::InvalidTitle);
    }
    Ok(title)
}

/// Canvas content that passed validation, with its stored JSON form.
#[derive(Debug)]
pub struct ValidatedContent<'a> {
    content: &'a CanvasContent,
    json: String,
}

impl ValidatedContent<'_> {
    /// The validated nodes and edges.
    pub fn content(&self) -> &CanvasContent {
        self.content
    }
}

/// Checks canvas content and prepares it for storage.
///
/// `canvas_id` is the canvas being saved, if it already exists.
///
/// # Errors
///
/// Returns an error describing the first inconsistency or exceeded limit.
pub fn validate_content<'a>(
    content: &'a CanvasContent,
    canvas_id: Option<&str>,
) -> Result<ValidatedContent<'a>> {
    let json = content::validate(content, canvas_id).map_err(CanvasError::InvalidContent)?;
    Ok(ValidatedContent { content, json })
}

fn parse_content(json: &str) -> Result<CanvasContent> {
    content::parse(json).map_err(|error| {
        CanvasError::Database(format!("Stored canvas content is invalid: {error}"))
    })
}

async fn insert_revision(
    connection: &Connection,
    canvas_id: &str,
    revision: i32,
    title: &str,
    content: &ValidatedContent<'_>,
) -> turso::Result<()> {
    connection
        .execute(
            "INSERT INTO canvas_revisions (canvas_id, revision, title, content)
             VALUES (?1, ?2, ?3, ?4)",
            params![canvas_id, revision, title, content.json.as_str()],
        )
        .await?;
    index(connection, canvas_id, title, content.content).await?;
    references::replace(connection, canvas_id, content.content).await
}

/// Indexes a canvas title, text cards, group labels, and edge labels for search.
async fn index(
    connection: &Connection,
    canvas_id: &str,
    title: &str,
    content: &CanvasContent,
) -> turso::Result<()> {
    let mut parts = vec![(SearchPart::Title, title)];
    for node in &content.nodes {
        let text = match &node.content {
            NodeContent::Text { text }
            | NodeContent::FreeText { text }
            | NodeContent::Shape { text, .. } => Some(text.as_str()),
            NodeContent::Group { label, .. } => label.as_deref(),
            _ => None,
        };
        if let Some(text) = text {
            parts.push((SearchPart::Node(node.id.clone()), text));
        }
    }
    for edge in &content.edges {
        if let Some(label) = &edge.label {
            parts.push((SearchPart::Edge(edge.id.clone()), label.as_str()));
        }
    }
    notium_search::replace(connection, SearchItemKind::Canvas, canvas_id, &parts).await
}

/// Indexes the current revision of every canvas for search.
///
/// # Errors
///
/// Returns an error if stored content cannot be read or storage fails.
pub async fn reindex(connection: &Connection) -> turso::Result<()> {
    for (id, title, content) in current_revisions(connection).await? {
        index(connection, &id, &title, &content).await?;
    }
    Ok(())
}

/// Indexes the references in the current revision of every canvas.
///
/// # Errors
///
/// Returns an error if stored content cannot be read or storage fails.
pub async fn backfill_references(connection: &Connection) -> turso::Result<()> {
    for (id, _, content) in current_revisions(connection).await? {
        references::replace(connection, &id, &content).await?;
    }
    Ok(())
}

async fn current_revisions(
    connection: &Connection,
) -> turso::Result<Vec<(String, String, CanvasContent)>> {
    let canvases = {
        let mut rows = connection
            .query(
                "SELECT c.id, r.title, r.content FROM canvases c
                 JOIN canvas_revisions r ON r.canvas_id = c.id AND r.revision = c.current_revision",
                (),
            )
            .await?;
        let mut canvases = Vec::new();
        while let Some(row) = rows.next().await? {
            canvases.push((
                row.get::<String>(0)?,
                row.get::<String>(1)?,
                row.get::<String>(2)?,
            ));
        }
        canvases
    };
    canvases
        .into_iter()
        .map(|(id, title, json)| {
            let content = content::parse(&json).map_err(|error| {
                turso::Error::ConversionFailure(format!(
                    "Stored canvas content is invalid: {error}"
                ))
            })?;
            Ok((id, title, content))
        })
        .collect()
}

async fn require_active_location(
    connection: &Connection,
    workspace_id: &str,
    folder_id: Option<&str>,
) -> Result<()> {
    if !location_is_active(connection, workspace_id, folder_id).await? {
        return Err(CanvasError::LocationUnavailable);
    }
    Ok(())
}

fn require_canvas_update(changed: u64) -> Result<()> {
    if changed == 0 {
        return Err(CanvasError::CanvasNotFound);
    }
    Ok(())
}
