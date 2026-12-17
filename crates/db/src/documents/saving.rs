//! Session-scoped grouping of document saves.

use std::{collections::HashMap, sync::Arc, time::Duration};

use serde::{Deserialize, Serialize};
use specta::Type;
use tokio::{
    sync::{Mutex, watch},
    task::AbortHandle,
    time::{Instant, sleep_until},
};
use uuid::Uuid;

use crate::Database;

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

type SaveResult = Option<Result<SaveOutcome>>;

struct PendingSave {
    id: Uuid,
    waiting: Option<WaitingSave>,
    outcome: watch::Sender<SaveResult>,
}

struct WaitingSave {
    draft: DocumentDraft,
    timer: AbortHandle,
}

/// Groups pending drafts by document and editor session before saving to Turso.
#[derive(Clone)]
pub struct SaveQueue {
    database: Database,
    pending: Arc<Mutex<HashMap<SaveTarget, PendingSave>>>,
}

impl SaveQueue {
    /// Creates an empty queue for a local database.
    pub fn new(database: Database) -> Self {
        Self {
            database,
            pending: Arc::new(Mutex::new(HashMap::new())),
        }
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
        validate_title(&draft.title)?;
        let receiver = {
            let mut pending = self.pending.lock().await;
            let id = Uuid::new_v4();
            let (outcome, receiver) = watch::channel(None);
            let waiting = if draft.grouping_window_ms == 0 {
                self.spawn_save(target.clone(), id, draft, outcome.clone());
                None
            } else {
                let deadline =
                    Instant::now() + Duration::from_millis(u64::from(draft.grouping_window_ms));
                let queue = self.clone();
                let timer_target = target.clone();
                let timer = tokio::spawn(async move {
                    sleep_until(deadline).await;
                    queue.start(&timer_target, Some(id)).await;
                })
                .abort_handle();
                Some(WaitingSave { draft, timer })
            };
            if let Some(previous) = pending.insert(
                target,
                PendingSave {
                    id,
                    waiting,
                    outcome,
                },
            ) && let Some(waiting) = previous.waiting
            {
                waiting.timer.abort();
                previous
                    .outcome
                    .send_replace(Some(Ok(SaveOutcome::Superseded)));
            }
            receiver
        };
        wait_for_save(receiver).await
    }

    /// Immediately saves the latest pending draft or awaits its in-progress save.
    ///
    /// Returns no outcome when the session has no unfinished save.
    ///
    /// # Errors
    ///
    /// Returns an error if the draft cannot be saved or the save is interrupted.
    pub async fn flush(&self, target: &SaveTarget) -> Result<Option<SaveOutcome>> {
        let Some(receiver) = self.start(target, None).await else {
            return Ok(None);
        };
        wait_for_save(receiver).await.map(Some)
    }

    async fn start(
        &self,
        target: &SaveTarget,
        timer_id: Option<Uuid>,
    ) -> Option<watch::Receiver<SaveResult>> {
        let mut pending = self.pending.lock().await;
        let job = pending.get_mut(target)?;
        if timer_id.is_some_and(|id| id != job.id) {
            return None;
        }
        let receiver = job.outcome.subscribe();
        if let Some(waiting) = job.waiting.take() {
            if timer_id.is_none() {
                waiting.timer.abort();
            }
            self.spawn_save(target.clone(), job.id, waiting.draft, job.outcome.clone());
        }
        Some(receiver)
    }

    fn spawn_save(
        &self,
        target: SaveTarget,
        id: Uuid,
        draft: DocumentDraft,
        outcome: watch::Sender<SaveResult>,
    ) {
        let queue = self.clone();
        tokio::spawn(async move {
            let result = save(
                &queue.database,
                &target.workspace_id,
                &target.document_id,
                draft.expected_revision,
                &draft.title,
                &draft.markdown,
            )
            .await
            .map(SaveOutcome::Saved);

            let mut pending = queue.pending.lock().await;
            if pending.get(&target).is_some_and(|job| job.id == id) {
                pending.remove(&target);
            }
            outcome.send_replace(Some(result));
        });
    }
}

async fn wait_for_save(mut receiver: watch::Receiver<SaveResult>) -> Result<SaveOutcome> {
    let outcome = receiver
        .wait_for(Option::is_some)
        .await
        .map_err(|_| DocumentError::SaveInterrupted)?;
    outcome
        .as_ref()
        .cloned()
        .ok_or(DocumentError::SaveInterrupted)?
}
