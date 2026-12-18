//! Session-scoped grouping of drafts before they are saved.
//!
//! Notes and canvases share this queue. Each kind supplies a [`Saver`] that
//! names its draft and result types and performs the save.

use std::{collections::HashMap, hash::Hash, sync::Arc, time::Duration};

use tokio::{
    sync::{Mutex, watch},
    task::AbortHandle,
    time::{Instant, sleep_until},
};
use uuid::Uuid;

/// Saves one kind of draft for the grouping queue.
pub(crate) trait Saver: Clone + Send + Sync + 'static {
    /// Identifies an editor session.
    type Target: Clone + Eq + Hash + Send + Sync + 'static;
    /// A complete draft to save.
    type Draft: Send + 'static;
    /// The saved item.
    type Saved: Clone + Send + Sync + 'static;
    /// A failure from validation or the save.
    type Error: Clone + Send + Sync + 'static;

    /// The wait after receiving a draft, in milliseconds. Zero saves immediately.
    fn window_ms(draft: &Self::Draft) -> u32;

    /// Checks a draft before it is queued.
    fn validate(draft: &Self::Draft) -> Result<(), Self::Error>;

    /// The error reported when a save ends without a result.
    fn interrupted() -> Self::Error;

    /// Saves a draft.
    fn save(
        &self,
        target: &Self::Target,
        draft: Self::Draft,
    ) -> impl Future<Output = Result<Self::Saved, Self::Error>> + Send;
}

/// Outcome of a submitted draft.
#[derive(Clone)]
pub(crate) enum Grouped<T> {
    /// The draft was saved.
    Saved(T),
    /// A more recent draft in the same session replaced this pending draft.
    Superseded,
}

type Outcome<S> = Option<Result<Grouped<<S as Saver>::Saved>, <S as Saver>::Error>>;

struct Pending<S: Saver> {
    id: Uuid,
    waiting: Option<Waiting<S>>,
    outcome: watch::Sender<Outcome<S>>,
}

struct Waiting<S: Saver> {
    draft: S::Draft,
    timer: AbortHandle,
}

/// Holds the latest draft per editor session until its window expires or it is flushed.
pub(crate) struct Grouper<S: Saver> {
    saver: S,
    pending: Arc<Mutex<HashMap<S::Target, Pending<S>>>>,
}

impl<S: Saver> Clone for Grouper<S> {
    fn clone(&self) -> Self {
        Self {
            saver: self.saver.clone(),
            pending: Arc::clone(&self.pending),
        }
    }
}

impl<S: Saver> Grouper<S> {
    pub(crate) fn new(saver: S) -> Self {
        Self {
            saver,
            pending: Arc::new(Mutex::new(HashMap::new())),
        }
    }

    /// Submits a draft and waits for its save result or supersession.
    ///
    /// The timer starts again on each new submission in the same session.
    pub(crate) async fn submit(
        &self,
        target: S::Target,
        draft: S::Draft,
    ) -> Result<Grouped<S::Saved>, S::Error> {
        S::validate(&draft)?;
        let receiver = {
            let mut pending = self.pending.lock().await;
            let id = Uuid::new_v4();
            let (outcome, receiver) = watch::channel(None);
            let window_ms = S::window_ms(&draft);
            let waiting = if window_ms == 0 {
                self.spawn_save(target.clone(), id, draft, outcome.clone());
                None
            } else {
                let deadline = Instant::now() + Duration::from_millis(u64::from(window_ms));
                let grouper = self.clone();
                let timer_target = target.clone();
                let timer = tokio::spawn(async move {
                    sleep_until(deadline).await;
                    grouper.start(&timer_target, Some(id)).await;
                })
                .abort_handle();
                Some(Waiting { draft, timer })
            };
            if let Some(previous) = pending.insert(
                target,
                Pending {
                    id,
                    waiting,
                    outcome,
                },
            ) && let Some(waiting) = previous.waiting
            {
                waiting.timer.abort();
                previous.outcome.send_replace(Some(Ok(Grouped::Superseded)));
            }
            receiver
        };
        wait_for::<S>(receiver).await
    }

    /// Immediately saves the latest pending draft or awaits its in-progress save.
    ///
    /// Returns no outcome when the session has no unfinished save.
    pub(crate) async fn flush(
        &self,
        target: &S::Target,
    ) -> Result<Option<Grouped<S::Saved>>, S::Error> {
        let Some(receiver) = self.start(target, None).await else {
            return Ok(None);
        };
        wait_for::<S>(receiver).await.map(Some)
    }

    async fn start(
        &self,
        target: &S::Target,
        timer_id: Option<Uuid>,
    ) -> Option<watch::Receiver<Outcome<S>>> {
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
        target: S::Target,
        id: Uuid,
        draft: S::Draft,
        outcome: watch::Sender<Outcome<S>>,
    ) {
        let grouper = self.clone();
        tokio::spawn(async move {
            let result = grouper.saver.save(&target, draft).await.map(Grouped::Saved);

            let mut pending = grouper.pending.lock().await;
            if pending.get(&target).is_some_and(|job| job.id == id) {
                pending.remove(&target);
            }
            outcome.send_replace(Some(result));
        });
    }
}

async fn wait_for<S: Saver>(
    mut receiver: watch::Receiver<Outcome<S>>,
) -> Result<Grouped<S::Saved>, S::Error> {
    let outcome = receiver
        .wait_for(Option::is_some)
        .await
        .map_err(|_| S::interrupted())?;
    outcome.as_ref().cloned().ok_or_else(S::interrupted)?
}
