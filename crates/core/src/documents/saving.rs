//! Session-scoped grouping of document saves.

use serde::{Deserialize, Serialize};
use specta::Type;

use crate::{
    Database,
    grouping::{Grouped, Grouper, Saver},
};

use super::{Document, DocumentError, Result, save, validate_title};

/// Identifies an editor session for one document in a workspace.
#[derive(Clone, Debug, Deserialize, Eq, Hash, PartialEq, Type)]
#[serde(rename_all = "camelCase")]
pub struct SaveTarget {
    /// Workspace of the document.
    pub workspace_id: String,
    /// Document being edited.
    pub document_id: String,
    /// Identifier assigned by the caller to this editor session.
    pub session_id: String,
}

/// A complete draft and the desired save window.
#[derive(Debug, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct DocumentDraft {
    /// The current revision the draft is based on.
    pub expected_revision: i32,
    /// Full title to save.
    pub title: String,
    /// Full Markdown to save.
    pub markdown: String,
    /// Wait after receiving this draft, in milliseconds. Zero saves immediately.
    pub grouping_window_ms: u32,
}

/// Outcome of a submitted draft.
#[derive(Clone, Debug, Serialize, Type)]
#[serde(tag = "status", content = "document", rename_all = "camelCase")]
pub enum SaveOutcome {
    /// The database accepted the draft using the document revision rules.
    Saved(Document),
    /// A more recent draft in the same session replaced this pending draft.
    Superseded,
}

#[derive(Clone)]
struct DocumentSaver {
    database: Database,
}

impl Saver for DocumentSaver {
    type Target = SaveTarget;
    type Draft = DocumentDraft;
    type Saved = Document;
    type Error = DocumentError;

    fn window_ms(draft: &DocumentDraft) -> u32 {
        draft.grouping_window_ms
    }

    fn validate(draft: &DocumentDraft) -> Result<()> {
        validate_title(&draft.title).map(|_| ())
    }

    fn interrupted() -> DocumentError {
        DocumentError::SaveInterrupted
    }

    async fn save(&self, target: &SaveTarget, draft: DocumentDraft) -> Result<Document> {
        save(
            &self.database,
            &target.workspace_id,
            &target.document_id,
            draft.expected_revision,
            &draft.title,
            &draft.markdown,
        )
        .await
    }
}

/// Groups pending drafts by document and editor session before saving to Turso.
#[derive(Clone)]
pub struct SaveQueue(Grouper<DocumentSaver>);

impl SaveQueue {
    /// Creates an empty queue for a local database.
    pub fn new(database: Database) -> Self {
        Self(Grouper::new(DocumentSaver { database }))
    }

    /// Submits a draft and waits for its save result or supersession.
    ///
    /// Pending drafts are held in memory until their selected window expires
    /// or they are flushed. The timer starts again on each new submission.
    ///
    /// # Errors
    ///
    /// Returns an error if validation or the eventual database save fails,
    /// the revision is stale, or the save is interrupted.
    pub async fn submit(&self, target: SaveTarget, draft: DocumentDraft) -> Result<SaveOutcome> {
        self.0.submit(target, draft).await.map(SaveOutcome::from)
    }

    /// Immediately saves the latest pending draft or awaits its in-progress save.
    ///
    /// Returns no outcome when the session has no unfinished save.
    ///
    /// # Errors
    ///
    /// Returns an error if the draft cannot be saved or the save is interrupted.
    pub async fn flush(&self, target: &SaveTarget) -> Result<Option<SaveOutcome>> {
        Ok(self.0.flush(target).await?.map(SaveOutcome::from))
    }
}

impl From<Grouped<Document>> for SaveOutcome {
    fn from(outcome: Grouped<Document>) -> Self {
        match outcome {
            Grouped::Saved(document) => Self::Saved(document),
            Grouped::Superseded => Self::Superseded,
        }
    }
}
