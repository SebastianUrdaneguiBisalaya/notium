use std::{
    error::Error,
    future::{Future, poll_fn},
    pin::Pin,
    task::Poll,
    time::Duration,
};

use notium_core::{
    documents::{
        self, DocumentError,
        history::{self, MarkdownChange},
        saving::{DocumentDraft, SaveOutcome, SaveQueue, SaveTarget},
    },
    initialize, workspaces,
};
use tokio::time::{Instant, advance};

#[test]
fn compares_and_restores_revisions_without_rewriting_history() -> Result<(), Box<dyn Error>> {
    let directory = tempfile::tempdir()?;
    tokio::runtime::Builder::new_current_thread()
        .build()?
        .block_on(async {
            let database = initialize(directory.path()).await?;
            let workspace = workspaces::create(&database, "Research").await?;
            let other = workspaces::create(&database, "Other").await?;
            let initial = documents::create(
                &database,
                &workspace.id,
                None,
                "Original",
                "keep\r\nremove\n",
            )
            .await?;
            let id = &initial.summary.id;
            documents::save(&database, &workspace.id, id, 1, "New", "keep\r\nadd").await?;

            let comparison = history::compare(&database, &workspace.id, id, 1, 2).await?;
            assert_eq!(comparison.from.title, "Original");
            assert_eq!(comparison.to.title, "New");
            assert_eq!(
                comparison.changes,
                [
                    MarkdownChange::Unchanged("keep\r\n".into()),
                    MarkdownChange::Removed("remove\n".into()),
                    MarkdownChange::Added("add".into()),
                ]
            );
            assert!(matches!(
                history::get(&database, &other.id, id, 1).await,
                Err(DocumentError::DocumentNotFound)
            ));
            assert!(matches!(
                history::get(&database, &workspace.id, id, 99).await,
                Err(DocumentError::RevisionNotFound)
            ));
            assert!(matches!(
                history::restore(&database, &workspace.id, id, 1, 1).await,
                Err(DocumentError::RevisionConflict(2))
            ));

            let restored = history::restore(&database, &workspace.id, id, 1, 2).await?;
            assert_eq!(restored.summary.revision, 3);
            assert_eq!(restored.summary.title, initial.summary.title);
            assert_eq!(restored.markdown, initial.markdown);
            let identical = history::restore(&database, &workspace.id, id, 1, 3).await?;
            assert_eq!(identical.summary.revision, 4);

            documents::delete(&database, &workspace.id, id).await?;
            let revisions = history::list(&database, &workspace.id, id).await?;
            assert_eq!(
                revisions
                    .iter()
                    .map(|item| item.revision)
                    .collect::<Vec<_>>(),
                [4, 3, 2, 1]
            );
            assert_eq!(
                history::get(&database, &workspace.id, id, 2)
                    .await?
                    .markdown,
                "keep\r\nadd"
            );
            assert!(matches!(
                history::restore(&database, &workspace.id, id, 1, 4).await,
                Err(DocumentError::DocumentNotFound)
            ));
            Ok(())
        })
}

#[test]
fn grouping_restarts_the_window_and_only_saves_the_latest_draft() -> Result<(), Box<dyn Error>> {
    let directory = tempfile::tempdir()?;
    tokio::runtime::Builder::new_current_thread()
        .enable_time()
        .start_paused(true)
        .build()?
        .block_on(async {
            let database = initialize(directory.path()).await?;
            let workspace = workspaces::create(&database, "Research").await?;
            let document = documents::create(&database, &workspace.id, None, "Note", "").await?;
            let (queue, target) = queue_for(&database, workspace.id, document.summary.id);
            let started = Instant::now();

            let mut first = Box::pin(queue.submit(target.clone(), draft("first", 100)));
            assert_pending(first.as_mut()).await;
            advance(Duration::from_millis(70)).await;

            let mut latest = Box::pin(queue.submit(target.clone(), draft("latest", 100)));
            assert_pending(latest.as_mut()).await;
            assert!(matches!(first.await?, SaveOutcome::Superseded));
            advance(Duration::from_millis(60)).await;
            assert_pending(latest.as_mut()).await;

            let SaveOutcome::Saved(saved) = latest.await? else {
                panic!("expected the latest draft to be saved");
            };
            assert!(started.elapsed() >= Duration::from_millis(170));
            assert_eq!(saved.summary.revision, 2);
            assert_eq!(saved.markdown, "latest");
            assert_eq!(
                history::list(&database, &target.workspace_id, &target.document_id)
                    .await?
                    .len(),
                2
            );
            Ok(())
        })
}

#[test]
fn flushing_saves_immediately_and_keeps_editor_sessions_separate() -> Result<(), Box<dyn Error>> {
    let directory = tempfile::tempdir()?;
    tokio::runtime::Builder::new_current_thread()
        .enable_time()
        .start_paused(true)
        .build()?
        .block_on(async {
            let database = initialize(directory.path()).await?;
            let workspace = workspaces::create(&database, "Research").await?;
            let document = documents::create(&database, &workspace.id, None, "Note", "").await?;
            let (queue, target) = queue_for(&database, workspace.id, document.summary.id);
            let unrelated = SaveTarget {
                session_id: "other".into(),
                ..target.clone()
            };
            let mut other_draft = Box::pin(queue.submit(unrelated, draft("other editor", 30_000)));
            assert_pending(other_draft.as_mut()).await;
            let started = Instant::now();
            let mut pending =
                Box::pin(queue.submit(target.clone(), draft("switching notes", 30_000)));
            assert_pending(pending.as_mut()).await;

            let Some(SaveOutcome::Saved(saved)) = queue.flush(&target).await? else {
                panic!("expected flush to save the pending draft");
            };
            assert!(started.elapsed() < Duration::from_secs(30));
            assert_eq!(saved.markdown, "switching notes");
            assert_eq!(saved.summary.revision, 2);
            assert!(matches!(
                pending.await?,
                SaveOutcome::Saved(outcome) if outcome.summary.revision == 2
            ));
            assert!(queue.flush(&target).await?.is_none());
            assert!(matches!(
                other_draft.await,
                Err(DocumentError::RevisionConflict(2))
            ));
            Ok(())
        })
}

#[test]
fn a_zero_window_saves_immediately_using_regular_revision_rules() -> Result<(), Box<dyn Error>> {
    let directory = tempfile::tempdir()?;
    tokio::runtime::Builder::new_current_thread()
        .enable_time()
        .start_paused(true)
        .build()?
        .block_on(async {
            let database = initialize(directory.path()).await?;
            let workspace = workspaces::create(&database, "Research").await?;
            let document = documents::create(&database, &workspace.id, None, "Note", "").await?;
            let (queue, target) = queue_for(&database, workspace.id, document.summary.id);
            let SaveOutcome::Saved(unchanged) = queue.submit(target.clone(), draft("", 0)).await?
            else {
                panic!("expected the immediate draft to complete");
            };
            assert_eq!(unchanged.summary.revision, 1);
            let mut delayed = Box::pin(queue.submit(target.clone(), draft("delayed", 30_000)));
            assert_pending(delayed.as_mut()).await;
            let SaveOutcome::Saved(changed) = queue.submit(target, draft("changed", 0)).await?
            else {
                panic!("expected the immediate draft to be stored");
            };
            assert_eq!(changed.summary.revision, 2);
            assert_eq!(changed.markdown, "changed");
            assert!(matches!(delayed.await?, SaveOutcome::Superseded));
            Ok(())
        })
}

fn queue_for(
    database: &notium_core::Database,
    workspace_id: String,
    document_id: String,
) -> (SaveQueue, SaveTarget) {
    (
        SaveQueue::new(database.clone()),
        SaveTarget {
            workspace_id,
            document_id,
            session_id: "editor".into(),
        },
    )
}

fn draft(markdown: &str, grouping_window_ms: u32) -> DocumentDraft {
    DocumentDraft {
        expected_revision: 1,
        title: "Note".into(),
        markdown: markdown.into(),
        grouping_window_ms,
    }
}

async fn assert_pending(mut future: Pin<&mut impl Future>) {
    poll_fn(|context| {
        assert!(future.as_mut().poll(context).is_pending());
        Poll::Ready(())
    })
    .await;
}
