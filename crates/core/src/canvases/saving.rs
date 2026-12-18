//! Session-scoped grouping of canvas saves.

use serde::{Deserialize, Serialize};
use specta::Type;

use crate::{
    Database,
    grouping::{Grouped, Grouper, Saver},
};

use super::{Canvas, CanvasContent, CanvasError, Result, save, validate_title};

/// Identifies an editor session for one canvas in a workspace.
#[derive(Clone, Debug, Deserialize, Eq, Hash, PartialEq, Type)]
#[serde(rename_all = "camelCase")]
pub struct CanvasSaveTarget {
    /// Workspace of the canvas.
    pub workspace_id: String,
    /// Canvas being edited.
    pub canvas_id: String,
    /// Identifier assigned by the caller to this editor session.
    pub session_id: String,
}

/// A complete canvas draft and the desired save window.
#[derive(Debug, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct CanvasDraft {
    /// The current revision the draft is based on.
    pub expected_revision: i32,
    /// Full title to save.
    pub title: String,
    /// Full nodes and edges to save.
    pub content: CanvasContent,
    /// Wait after receiving this draft, in milliseconds. Zero saves immediately.
    pub grouping_window_ms: u32,
}

/// Outcome of a submitted canvas draft.
#[derive(Clone, Debug, Serialize, Type)]
#[serde(tag = "status", content = "canvas", rename_all = "camelCase")]
pub enum CanvasSaveOutcome {
    /// The database accepted the draft using the canvas revision rules.
    Saved(Canvas),
    /// A more recent draft in the same session replaced this pending draft.
    Superseded,
}

impl From<Grouped<Canvas>> for CanvasSaveOutcome {
    fn from(outcome: Grouped<Canvas>) -> Self {
        match outcome {
            Grouped::Saved(canvas) => Self::Saved(canvas),
            Grouped::Superseded => Self::Superseded,
        }
    }
}

#[derive(Clone)]
struct CanvasSaver {
    database: Database,
}

impl Saver for CanvasSaver {
    type Target = CanvasSaveTarget;
    type Draft = CanvasDraft;
    type Saved = Canvas;
    type Error = CanvasError;

    fn window_ms(draft: &CanvasDraft) -> u32 {
        draft.grouping_window_ms
    }

    fn validate(draft: &CanvasDraft) -> Result<()> {
        validate_title(&draft.title).map(|_| ())
    }

    fn interrupted() -> CanvasError {
        CanvasError::SaveInterrupted
    }

    async fn save(&self, target: &CanvasSaveTarget, draft: CanvasDraft) -> Result<Canvas> {
        save(
            &self.database,
            &target.workspace_id,
            &target.canvas_id,
            draft.expected_revision,
            &draft.title,
            &draft.content,
        )
        .await
    }
}

/// Groups pending canvas drafts by canvas and editor session before saving.
///
/// The editor can submit a draft whenever the user finishes a change, such
/// as dropping a node, and choose how long to wait for more changes.
#[derive(Clone)]
pub struct CanvasSaveQueue(Grouper<CanvasSaver>);

impl CanvasSaveQueue {
    /// Creates an empty queue for a local database.
    pub fn new(database: Database) -> Self {
        Self(Grouper::new(CanvasSaver { database }))
    }

    /// Submits a draft and waits for its save result or supersession.
    ///
    /// # Errors
    ///
    /// Returns an error if validation or the eventual database save fails,
    /// the revision is stale, or the save is interrupted.
    pub async fn submit(
        &self,
        target: CanvasSaveTarget,
        draft: CanvasDraft,
    ) -> Result<CanvasSaveOutcome> {
        self.0
            .submit(target, draft)
            .await
            .map(CanvasSaveOutcome::from)
    }

    /// Immediately saves the latest pending draft or awaits its in-progress save.
    ///
    /// Returns no outcome when the session has no unfinished save.
    ///
    /// # Errors
    ///
    /// Returns an error if the draft cannot be saved or the save is interrupted.
    pub async fn flush(&self, target: &CanvasSaveTarget) -> Result<Option<CanvasSaveOutcome>> {
        Ok(self.0.flush(target).await?.map(CanvasSaveOutcome::from))
    }
}
