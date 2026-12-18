//! Canvas history queries and restoration.

pub use notium_canvases::history::{CanvasRevision, CanvasRevisionSummary, get, list};
use notium_canvases::{
    history::read_revision, read_active, require_current_revision, validate_content,
};

use crate::{Database, write};

use super::{Canvas, Result, RevisionKind, append_revision};

/// Appends a historical snapshot as a new revision and updates links.
///
/// Newer revisions stay in the history. Restoring an older title rewrites
/// links to the canvas in other notes and canvases.
///
/// # Errors
///
/// Returns an error if the canvas or source revision is unavailable, the
/// expected revision is stale, or storage fails.
pub async fn restore(
    database: &Database,
    workspace_id: &str,
    canvas_id: &str,
    source_revision: i32,
    expected_revision: i32,
) -> Result<Canvas> {
    write(database, async |transaction| {
        let current = read_active(transaction, workspace_id, canvas_id).await?;
        require_current_revision(current.summary.revision, expected_revision)?;
        let source = read_revision(transaction, canvas_id, source_revision).await?;
        let stored = validate_content(&source.content, Some(canvas_id))?;
        append_revision(
            transaction,
            &current,
            &source.summary.title,
            &stored,
            RevisionKind::Restore,
        )
        .await
    })
    .await
}
