//! Text cards converted into notes.

use serde::Serialize;
use specta::Type;

use notium_canvases::{read_active, require_current_revision, validate_content, write_revision};
use notium_documents::{Document, DocumentError};
use notium_links as links;

use crate::{Database, write};

use super::{Canvas, CanvasError, NodeContent, Result};

/// The note created from a text card and the canvas that now shows it.
#[derive(Debug, Serialize, Type)]
pub struct CardConversion {
    /// The canvas, whose new revision shows the note in place of the card.
    pub canvas: Canvas,
    /// The note created with the card's text.
    pub document: Document,
}

/// Converts a text card into a note in one transaction.
///
/// The note is created in the canvas's folder with the given title and the
/// card's text. The card becomes a node that shows the note, with the same ID,
/// position, size, color, and edges, in a new canvas revision.
///
/// # Errors
///
/// Returns an error if the canvas is unavailable, its revision is stale, the
/// node is not a text card, the title is blank, the revision limit is
/// reached, or storage fails.
pub async fn convert_card(
    database: &Database,
    workspace_id: &str,
    canvas_id: &str,
    node_id: &str,
    expected_revision: i32,
    title: &str,
) -> Result<CardConversion> {
    write(database, async |transaction| {
        let current = read_active(transaction, workspace_id, canvas_id).await?;
        require_current_revision(current.summary.revision, expected_revision)?;
        let mut content = current.content;
        let node = content
            .nodes
            .iter_mut()
            .find(|node| node.id == node_id)
            .ok_or(CanvasError::CardNotFound)?;
        let NodeContent::Text { text } = &node.content else {
            return Err(CanvasError::CardNotFound);
        };
        let document = notium_documents::create(
            transaction,
            workspace_id,
            current.summary.folder_id.as_deref(),
            title,
            text,
        )
        .await
        .map_err(|error| match error {
            DocumentError::InvalidTitle => CanvasError::InvalidTitle,
            DocumentError::LocationUnavailable => CanvasError::LocationUnavailable,
            error => CanvasError::Database(error.to_string()),
        })?;
        node.content = NodeContent::Note {
            note_id: document.summary.id.clone(),
            subpath: None,
        };
        let stored = validate_content(&content, Some(canvas_id))?;
        write_revision(
            transaction,
            canvas_id,
            current.summary.revision,
            &current.summary.title,
            &stored,
        )
        .await?;
        links::rebuild(transaction, workspace_id).await?;
        Ok(CardConversion {
            canvas: read_active(transaction, workspace_id, canvas_id).await?,
            document,
        })
    })
    .await
}
