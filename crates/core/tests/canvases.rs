use std::{
    error::Error,
    future::{Future, poll_fn},
    pin::Pin,
    task::Poll,
    time::Duration,
};

use notium_core::{
    Database,
    canvases::{
        self, BackgroundStyle, CanvasColor, CanvasContent, CanvasEdge, CanvasError, CanvasNode,
        EdgeEnd, NodeContent, NodeSide, Viewport, history,
        saving::{CanvasDraft, CanvasSaveOutcome, CanvasSaveQueue, CanvasSaveTarget},
    },
    initialize,
    workspaces::{self, LibraryView, folders},
};
use tokio::time::{Instant, advance};

fn node(id: &str, x: i32, content: NodeContent) -> CanvasNode {
    CanvasNode {
        scale: None,
        id: id.into(),
        x,
        y: 0,
        width: 240,
        height: 120,
        color: None,
        content,
    }
}

fn card(id: &str, text: &str) -> CanvasNode {
    node(id, 0, NodeContent::Text { text: text.into() })
}

fn board() -> CanvasContent {
    CanvasContent {
        nodes: vec![
            node(
                "frame",
                -20,
                NodeContent::Group {
                    label: Some("Plan".into()),
                    background: Some("image".into()),
                    background_style: Some(BackgroundStyle::Ratio),
                },
            ),
            card("idea", "# Idea"),
            node(
                "note",
                300,
                NodeContent::Note {
                    note_id: "note-id".into(),
                    subpath: Some("#Goals".into()),
                },
            ),
            node(
                "site",
                600,
                NodeContent::Link {
                    url: "https://jsoncanvas.org".into(),
                },
            ),
        ],
        edges: vec![CanvasEdge {
            id: "edge".into(),
            from_node: "idea".into(),
            from_side: Some(NodeSide::Right),
            from_end: None,
            to_node: "note".into(),
            to_side: Some(NodeSide::Left),
            to_end: Some(EdgeEnd::Arrow),
            label: Some("explains".into()),
            color: Some(CanvasColor("4".into())),
        }],
    }
}

fn run(
    test: impl AsyncFnOnce(Database) -> Result<(), Box<dyn Error>>,
) -> Result<(), Box<dyn Error>> {
    let directory = tempfile::tempdir()?;
    tokio::runtime::Builder::new_current_thread()
        .enable_time()
        .build()?
        .block_on(async {
            let database = initialize(directory.path()).await?;
            test(database).await
        })
}

async fn revision_count(database: &Database, canvas_id: &str) -> Result<i64, Box<dyn Error>> {
    let connection = database.connect()?;
    let mut rows = connection
        .query(
            "SELECT COUNT(*) FROM canvas_revisions WHERE canvas_id = ?1",
            [canvas_id],
        )
        .await?;
    Ok(rows.next().await?.ok_or("no count")?.get::<i64>(0)?)
}

async fn row_count(database: &Database, table: &str) -> Result<i64, Box<dyn Error>> {
    let connection = database.connect()?;
    let mut rows = connection
        .query(&format!("SELECT COUNT(*) FROM {table}"), ())
        .await?;
    Ok(rows.next().await?.ok_or("no count")?.get::<i64>(0)?)
}

#[test]
fn saves_full_snapshots_with_conflict_checks() -> Result<(), Box<dyn Error>> {
    run(async |database| {
        let workspace = workspaces::create(&database, "Research").await?;
        let empty = CanvasContent::default();
        assert!(matches!(
            canvases::create(&database, &workspace.id, None, "  ", &empty).await,
            Err(CanvasError::InvalidTitle)
        ));

        let canvas = canvases::create(&database, &workspace.id, None, " Board ", &board()).await?;
        let id = canvas.summary.id.as_str();
        assert_eq!(canvas.summary.title, "Board");
        assert_eq!(canvas.summary.revision, 1);
        assert_eq!(canvas.summary.created_at, canvas.summary.saved_at);
        assert_eq!(canvas.content, board());
        assert_eq!(canvas.viewport, None);

        let unchanged = canvases::save(&database, &workspace.id, id, 1, "Board", &board()).await?;
        assert_eq!(unchanged.summary.revision, 1);
        assert_eq!(unchanged.summary.saved_at, canvas.summary.saved_at);

        let renamed = canvases::save(&database, &workspace.id, id, 1, "Roadmap", &board()).await?;
        assert_eq!(renamed.summary.revision, 2);
        assert_eq!(renamed.summary.title, "Roadmap");

        let mut moved = board();
        moved.nodes[1].x = 480;
        moved.edges.clear();
        let edited = canvases::save(&database, &workspace.id, id, 2, "Roadmap", &moved).await?;
        assert_eq!(edited.summary.revision, 3);
        assert_eq!(edited.content, moved);
        assert_eq!(edited.summary.created_at, canvas.summary.created_at);

        assert!(matches!(
            canvases::save(&database, &workspace.id, id, 2, "Roadmap", &board()).await,
            Err(CanvasError::RevisionConflict(3))
        ));
        let other = workspaces::create(&database, "Other").await?;
        assert!(matches!(
            canvases::get(&database, &other.id, id).await,
            Err(CanvasError::CanvasNotFound)
        ));
        assert_eq!(revision_count(&database, id).await?, 3);
        Ok(())
    })
}

#[test]
fn rejects_invalid_content_without_storing_anything() -> Result<(), Box<dyn Error>> {
    run(async |database| {
        let workspace = workspaces::create(&database, "Research").await?;
        let mut dangling = board();
        dangling.edges[0].to_node = "missing".into();
        assert!(matches!(
            canvases::create(&database, &workspace.id, None, "Board", &dangling).await,
            Err(CanvasError::InvalidContent(_))
        ));
        assert_eq!(row_count(&database, "canvases").await?, 0);

        let canvas = canvases::create(&database, &workspace.id, None, "Board", &board()).await?;
        let id = canvas.summary.id.clone();
        let duplicate = CanvasContent {
            nodes: vec![card("same", "a"), card("same", "b")],
            edges: vec![],
        };
        let own = CanvasContent {
            nodes: vec![node(
                "self",
                0,
                NodeContent::Canvas {
                    canvas_id: id.clone(),
                },
            )],
            edges: vec![],
        };
        let other_canvas = CanvasContent {
            nodes: vec![node(
                "board",
                0,
                NodeContent::Canvas {
                    canvas_id: "another".into(),
                },
            )],
            edges: vec![],
        };
        for invalid in [duplicate, own] {
            assert!(matches!(
                canvases::save(&database, &workspace.id, &id, 1, "Board", &invalid).await,
                Err(CanvasError::InvalidContent(_))
            ));
        }
        assert_eq!(revision_count(&database, &id).await?, 1);
        let saved =
            canvases::save(&database, &workspace.id, &id, 1, "Board", &other_canvas).await?;
        assert_eq!(saved.summary.revision, 2);
        Ok(())
    })
}

#[test]
fn lists_and_restores_revisions_as_new_snapshots() -> Result<(), Box<dyn Error>> {
    run(async |database| {
        let workspace = workspaces::create(&database, "Research").await?;
        let canvas = canvases::create(&database, &workspace.id, None, "Board", &board()).await?;
        let id = canvas.summary.id.as_str();
        let empty = CanvasContent::default();
        canvases::save(&database, &workspace.id, id, 1, "Cleared", &empty).await?;

        let revisions = history::list(&database, &workspace.id, id).await?;
        assert_eq!(
            revisions
                .iter()
                .map(|revision| (revision.revision, revision.title.as_str()))
                .collect::<Vec<_>>(),
            [(2, "Cleared"), (1, "Board")]
        );
        let first = history::get(&database, &workspace.id, id, 1).await?;
        assert_eq!(first.content, board());
        assert!(matches!(
            history::get(&database, &workspace.id, id, 9).await,
            Err(CanvasError::RevisionNotFound)
        ));

        assert!(matches!(
            history::restore(&database, &workspace.id, id, 1, 1).await,
            Err(CanvasError::RevisionConflict(2))
        ));
        let restored = history::restore(&database, &workspace.id, id, 1, 2).await?;
        assert_eq!(restored.summary.revision, 3);
        assert_eq!(restored.summary.title, "Board");
        assert_eq!(restored.content, board());
        assert_eq!(history::list(&database, &workspace.id, id).await?.len(), 3);
        Ok(())
    })
}

#[test]
fn stores_the_viewport_without_creating_revisions() -> Result<(), Box<dyn Error>> {
    run(async |database| {
        let workspace = workspaces::create(&database, "Research").await?;
        let canvas = canvases::create(&database, &workspace.id, None, "Board", &board()).await?;
        let id = canvas.summary.id.as_str();
        let viewport = Viewport {
            x: -1200,
            y: 340,
            zoom_percent: 75,
        };
        canvases::set_viewport(&database, &workspace.id, id, viewport).await?;
        let reopened = canvases::get(&database, &workspace.id, id).await?;
        assert_eq!(reopened.viewport, Some(viewport));
        assert_eq!(reopened.summary.revision, 1);
        assert_eq!(revision_count(&database, id).await?, 1);

        for zoom_percent in [0, 10_001] {
            assert!(matches!(
                canvases::set_viewport(
                    &database,
                    &workspace.id,
                    id,
                    Viewport {
                        zoom_percent,
                        ..viewport
                    }
                )
                .await,
                Err(CanvasError::InvalidViewport)
            ));
        }
        canvases::delete(&database, &workspace.id, id).await?;
        assert!(matches!(
            canvases::set_viewport(&database, &workspace.id, id, viewport).await,
            Err(CanvasError::CanvasNotFound)
        ));
        Ok(())
    })
}

#[test]
fn follows_note_location_and_trash_rules() -> Result<(), Box<dyn Error>> {
    run(async |database| {
        let workspace = workspaces::create(&database, "Research").await?;
        let projects = folders::create(&database, &workspace.id, None, "Projects").await?;
        let archive = folders::create(&database, &workspace.id, None, "Archive").await?;
        let canvas = canvases::create(
            &database,
            &workspace.id,
            Some(&projects.id),
            "Board",
            &board(),
        )
        .await?;
        let id = canvas.summary.id.as_str();

        canvases::move_to(&database, &workspace.id, id, Some(&archive.id)).await?;
        let moved = canvases::get(&database, &workspace.id, id).await?;
        assert_eq!(
            moved.summary.folder_id.as_deref(),
            Some(archive.id.as_str())
        );
        assert!(matches!(
            canvases::move_to(&database, &workspace.id, id, Some("missing")).await,
            Err(CanvasError::LocationUnavailable)
        ));

        folders::delete(&database, &workspace.id, &archive.id).await?;
        assert!(
            canvases::list(&database, &workspace.id, LibraryView::Active)
                .await?
                .is_empty()
        );
        assert!(
            canvases::list(&database, &workspace.id, LibraryView::Trash)
                .await?
                .is_empty()
        );
        assert!(matches!(
            canvases::get(&database, &workspace.id, id).await,
            Err(CanvasError::CanvasNotFound)
        ));
        assert!(matches!(
            canvases::create(&database, &workspace.id, Some(&archive.id), "New", &board()).await,
            Err(CanvasError::LocationUnavailable)
        ));
        folders::restore(&database, &workspace.id, &archive.id).await?;
        assert_eq!(
            canvases::list(&database, &workspace.id, LibraryView::Active)
                .await?
                .len(),
            1
        );

        assert!(matches!(
            canvases::purge(&database, &workspace.id, id).await,
            Err(CanvasError::NotInTrash)
        ));
        canvases::delete(&database, &workspace.id, id).await?;
        let trash = canvases::list(&database, &workspace.id, LibraryView::Trash).await?;
        assert_eq!(trash.len(), 1);
        assert!(trash[0].deleted_at.is_some());

        folders::delete(&database, &workspace.id, &archive.id).await?;
        assert!(matches!(
            canvases::restore(&database, &workspace.id, id).await,
            Err(CanvasError::LocationUnavailable)
        ));
        folders::restore(&database, &workspace.id, &archive.id).await?;
        canvases::restore(&database, &workspace.id, id).await?;
        assert_eq!(
            canvases::get(&database, &workspace.id, id)
                .await?
                .summary
                .revision,
            1
        );

        workspaces::delete(&database, &workspace.id).await?;
        assert!(matches!(
            canvases::get(&database, &workspace.id, id).await,
            Err(CanvasError::CanvasNotFound)
        ));
        workspaces::restore(&database, &workspace.id).await?;
        canvases::get(&database, &workspace.id, id).await?;

        canvases::delete(&database, &workspace.id, id).await?;
        canvases::purge(&database, &workspace.id, id).await?;
        assert!(matches!(
            history::list(&database, &workspace.id, id).await,
            Err(CanvasError::CanvasNotFound)
        ));
        assert_eq!(row_count(&database, "canvas_revisions").await?, 0);
        Ok(())
    })
}

#[test]
fn permanently_deleting_folders_and_workspaces_removes_their_canvases() -> Result<(), Box<dyn Error>>
{
    run(async |database| {
        let workspace = workspaces::create(&database, "Research").await?;
        let parent = folders::create(&database, &workspace.id, None, "Parent").await?;
        let child = folders::create(&database, &workspace.id, Some(&parent.id), "Child").await?;
        canvases::create(
            &database,
            &workspace.id,
            Some(&child.id),
            "Nested",
            &board(),
        )
        .await?;
        let root = canvases::create(&database, &workspace.id, None, "Root", &board()).await?;

        folders::delete(&database, &workspace.id, &parent.id).await?;
        folders::purge(&database, &workspace.id, &parent.id).await?;
        let remaining = canvases::list(&database, &workspace.id, LibraryView::Active).await?;
        assert_eq!(remaining.len(), 1);
        assert_eq!(remaining[0].id, root.summary.id);
        assert_eq!(row_count(&database, "canvases").await?, 1);
        assert_eq!(row_count(&database, "canvas_revisions").await?, 1);

        workspaces::delete(&database, &workspace.id).await?;
        let attachments = tempfile::tempdir()?;
        let store = notium_core::attachments::AttachmentStore::new(attachments.path())?;
        workspaces::purge(&database, &store, &workspace.id).await?;
        assert_eq!(row_count(&database, "canvases").await?, 0);
        assert_eq!(row_count(&database, "canvas_revisions").await?, 0);
        Ok(())
    })
}

#[test]
fn groups_canvas_drafts_per_editor_session() -> Result<(), Box<dyn Error>> {
    let directory = tempfile::tempdir()?;
    tokio::runtime::Builder::new_current_thread()
        .enable_time()
        .start_paused(true)
        .build()?
        .block_on(async {
            let database = initialize(directory.path()).await?;
            let workspace = workspaces::create(&database, "Research").await?;
            let canvas = canvases::create(
                &database,
                &workspace.id,
                None,
                "Board",
                &CanvasContent::default(),
            )
            .await?;
            let queue = CanvasSaveQueue::new(database.clone());
            let target = CanvasSaveTarget {
                workspace_id: workspace.id.clone(),
                canvas_id: canvas.summary.id.clone(),
                session_id: "editor".into(),
            };
            let draft = |text: &str, grouping_window_ms| CanvasDraft {
                expected_revision: 1,
                title: "Board".into(),
                content: CanvasContent {
                    nodes: vec![card("card", text)],
                    edges: vec![],
                },
                grouping_window_ms,
            };

            assert!(matches!(
                queue
                    .submit(
                        target.clone(),
                        CanvasDraft {
                            title: " ".into(),
                            ..draft("blank", 0)
                        }
                    )
                    .await,
                Err(CanvasError::InvalidTitle)
            ));

            let started = Instant::now();
            let mut first = Box::pin(queue.submit(target.clone(), draft("first", 1_000)));
            assert_pending(first.as_mut()).await;
            let mut second = Box::pin(queue.submit(target.clone(), draft("second", 1_000)));
            assert_pending(second.as_mut()).await;
            assert!(matches!(first.await?, CanvasSaveOutcome::Superseded));

            advance(Duration::from_millis(1_000)).await;
            let CanvasSaveOutcome::Saved(saved) = second.await? else {
                panic!("expected the latest draft to be saved");
            };
            assert!(started.elapsed() >= Duration::from_millis(1_000));
            assert_eq!(saved.summary.revision, 2);
            assert_eq!(
                saved.content.nodes[0].content,
                NodeContent::Text {
                    text: "second".into()
                }
            );

            let mut pending = Box::pin(queue.submit(
                target.clone(),
                CanvasDraft {
                    expected_revision: 2,
                    ..draft("flushed", 30_000)
                },
            ));
            assert_pending(pending.as_mut()).await;
            let Some(CanvasSaveOutcome::Saved(flushed)) = queue.flush(&target).await? else {
                panic!("expected flush to save the pending draft");
            };
            assert_eq!(flushed.summary.revision, 3);
            assert!(matches!(pending.await?, CanvasSaveOutcome::Saved(_)));
            assert!(queue.flush(&target).await?.is_none());
            Ok(())
        })
}

async fn assert_pending(mut future: Pin<&mut impl Future>) {
    poll_fn(|context| {
        assert!(future.as_mut().poll(context).is_pending());
        Poll::Ready(())
    })
    .await;
}
