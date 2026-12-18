//! Canvas operations coordinated with the link index in database transactions.

pub mod cards;
pub mod history;
pub mod import;
pub mod saving;

pub use notium_canvases::{
    Canvas, CanvasContent, CanvasError, CanvasSummary, MAX_ZOOM_PERCENT, MIN_ZOOM_PERCENT,
    Viewport,
    content::{
        BackgroundStyle, CanvasColor, CanvasEdge, CanvasNode, EdgeEnd, MAX_CONTENT_BYTES,
        MAX_EDGES, MAX_NODES, NodeContent, NodeSide,
    },
    get, list,
    references::{CanvasTarget, referencing},
    set_viewport,
};
use notium_canvases::{
    ValidatedContent, read_active, require_current_revision, validate_content, validate_title,
    write_revision,
};
use notium_links as links;
use turso::transaction::Transaction;

use crate::{Database, write};

type Result<T> = std::result::Result<T, CanvasError>;

/// Creates a canvas, records its initial revision, and indexes its links.
///
/// # Errors
///
/// Returns an error if the title, content, or location is invalid or storage fails.
pub async fn create(
    database: &Database,
    workspace_id: &str,
    folder_id: Option<&str>,
    title: &str,
    content: &CanvasContent,
) -> Result<Canvas> {
    write(database, async |transaction| {
        let canvas =
            notium_canvases::create(transaction, workspace_id, folder_id, title, content).await?;
        links::rebuild(transaction, workspace_id).await?;
        Ok(canvas)
    })
    .await
}

/// Saves the full title and content based on the current revision.
///
/// Saving a new title renames the canvas and rewrites links to it in other
/// notes and canvases, and in its own text cards, so they keep resolving.
/// Identical title and content keep the current revision.
///
/// # Errors
///
/// Returns an error if the title or content is invalid, the canvas or revision
/// is unavailable, the revision limit is reached, or storage fails.
pub async fn save(
    database: &Database,
    workspace_id: &str,
    canvas_id: &str,
    expected_revision: i32,
    title: &str,
    content: &CanvasContent,
) -> Result<Canvas> {
    let title = validate_title(title)?;
    let stored = validate_content(content, Some(canvas_id))?;
    write(database, async |transaction| {
        let current = read_active(transaction, workspace_id, canvas_id).await?;
        require_current_revision(current.summary.revision, expected_revision)?;
        if current.summary.title == title && current.content == *content {
            return Ok(current);
        }
        append_revision(transaction, &current, title, &stored, RevisionKind::Edit).await
    })
    .await
}

/// Moves an active canvas to another folder or the workspace root and
/// preserves links to and from it.
///
/// # Errors
///
/// Returns an error if the canvas or destination is unavailable or storage fails.
pub async fn move_to(
    database: &Database,
    workspace_id: &str,
    canvas_id: &str,
    folder_id: Option<&str>,
) -> Result<()> {
    write(database, async |transaction| {
        let before = links::Snapshot::load(transaction, workspace_id).await?;
        notium_canvases::move_to(transaction, workspace_id, canvas_id, folder_id).await?;
        links::reconcile_locations(transaction, workspace_id, &before).await?;
        Ok(())
    })
    .await
}

/// Moves a canvas to the trash and updates active links.
///
/// # Errors
///
/// Returns an error if the canvas is unavailable or storage fails.
pub async fn delete(database: &Database, workspace_id: &str, canvas_id: &str) -> Result<()> {
    write(database, async |transaction| {
        notium_canvases::delete(transaction, workspace_id, canvas_id).await?;
        links::rebuild(transaction, workspace_id).await?;
        Ok(())
    })
    .await
}

/// Restores a canvas from the trash to its original location and indexes
/// its links again.
///
/// # Errors
///
/// Returns an error if the canvas or its location is unavailable or storage fails.
pub async fn restore(database: &Database, workspace_id: &str, canvas_id: &str) -> Result<()> {
    write(database, async |transaction| {
        notium_canvases::restore(transaction, workspace_id, canvas_id).await?;
        links::rebuild(transaction, workspace_id).await?;
        Ok(())
    })
    .await
}

/// Permanently deletes a canvas in the trash with its revisions.
///
/// # Errors
///
/// Returns an error if the canvas is missing or not in the trash, or storage fails.
pub async fn purge(database: &Database, workspace_id: &str, canvas_id: &str) -> Result<()> {
    write(database, async |transaction| {
        notium_canvases::require_trashed(transaction, workspace_id, canvas_id).await?;
        links::clear(transaction, workspace_id).await?;
        notium_canvases::purge(transaction, workspace_id, &[canvas_id.to_owned()]).await?;
        links::rebuild(transaction, workspace_id).await?;
        Ok(())
    })
    .await
}

enum RevisionKind {
    Edit,
    Restore,
}

/// Appends a revision and updates links. A new title rewrites links to the
/// canvas elsewhere and, for an edit, in its own text cards.
async fn append_revision(
    transaction: &Transaction<'_>,
    current: &Canvas,
    title: &str,
    content: &ValidatedContent<'_>,
    kind: RevisionKind,
) -> Result<Canvas> {
    let summary = &current.summary;
    let title_changed = summary.title != title;
    let rewritten = if title_changed {
        let renamed =
            links::rewrite_title(transaction, &summary.workspace_id, &summary.id, title).await?;
        match kind {
            RevisionKind::Edit => renamed.rewrite_canvas(&summary.id, content.content()),
            RevisionKind::Restore => None,
        }
    } else {
        None
    };
    let validated;
    let content = match &rewritten {
        Some(rewritten) => {
            validated = validate_content(rewritten, Some(&summary.id))?;
            &validated
        }
        None => content,
    };
    write_revision(transaction, &summary.id, summary.revision, title, content).await?;
    if title_changed {
        links::rebuild(transaction, &summary.workspace_id).await?;
    } else {
        links::refresh_canvas(
            transaction,
            &summary.workspace_id,
            &summary.id,
            content.content(),
        )
        .await?;
    }
    read_active(transaction, &summary.workspace_id, &summary.id).await
}
