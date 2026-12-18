use std::{error::Error, fs, path::Path};

use notium_core::{
    Database,
    attachments::{self, AttachmentError, AttachmentStore},
    canvases::{
        self, BackgroundStyle, CanvasContent, CanvasNode, CanvasSummary, CanvasTarget, NodeContent,
        history,
    },
    documents, initialize,
    workspaces::{self, folders},
};
use notium_db::open_local;

fn run(
    test: impl AsyncFnOnce(Database, AttachmentStore, &Path) -> Result<(), Box<dyn Error>>,
) -> Result<(), Box<dyn Error>> {
    let directory = tempfile::tempdir()?;
    let app_data = directory.path().join("app-data");
    tokio::runtime::Builder::new_current_thread()
        .enable_time()
        .build()?
        .block_on(async {
            let database = initialize(&app_data).await?;
            let store = AttachmentStore::new(&app_data)?;
            test(database, store, directory.path()).await
        })
}

fn node(id: &str, content: NodeContent) -> CanvasNode {
    CanvasNode {
        scale: None,
        id: id.into(),
        x: 0,
        y: 0,
        width: 200,
        height: 100,
        color: None,
        content,
    }
}

fn note_node(id: &str, note_id: &str) -> CanvasNode {
    node(
        id,
        NodeContent::Note {
            note_id: note_id.into(),
            subpath: None,
        },
    )
}

fn content(nodes: Vec<CanvasNode>) -> CanvasContent {
    CanvasContent {
        nodes,
        edges: vec![],
    }
}

fn titles(canvases: &[CanvasSummary]) -> Vec<&str> {
    canvases
        .iter()
        .map(|canvas| canvas.title.as_str())
        .collect()
}

async fn reference_count(database: &Database, canvas_id: &str) -> Result<i64, Box<dyn Error>> {
    let connection = database.connect()?;
    let mut rows = connection
        .query(
            "SELECT COUNT(*) FROM canvas_references WHERE canvas_id = ?1",
            [canvas_id],
        )
        .await?;
    Ok(rows.next().await?.ok_or("no count")?.get::<i64>(0)?)
}

#[test]
fn lists_the_canvases_that_reference_notes_attachments_and_canvases() -> Result<(), Box<dyn Error>>
{
    run(async |database, store, directory| {
        let workspace = workspaces::create(&database, "Research").await?;
        let note = documents::create(&database, &workspace.id, None, "Plan", "").await?;
        let note_id = note.summary.id.as_str();
        let source = directory.join("map.png");
        fs::write(&source, b"png")?;
        let image = attachments::attach(&database, &store, &workspace.id, &source).await?;

        let first = canvases::create(
            &database,
            &workspace.id,
            None,
            "First",
            &content(vec![node(
                "goals",
                NodeContent::Note {
                    note_id: note_id.into(),
                    subpath: Some("#Goals".into()),
                },
            )]),
        )
        .await?;
        let first_id = first.summary.id.as_str();
        let overview = canvases::create(
            &database,
            &workspace.id,
            None,
            "Overview",
            &content(vec![
                node(
                    "board",
                    NodeContent::Canvas {
                        canvas_id: first_id.into(),
                    },
                ),
                node(
                    "frame",
                    NodeContent::Group {
                        label: None,
                        background: Some(image.id.clone()),
                        background_style: Some(BackgroundStyle::Cover),
                    },
                ),
                note_node("plan", note_id),
            ]),
        )
        .await?;
        let overview_id = overview.summary.id.as_str();

        let referencing = async |target: CanvasTarget| {
            canvases::referencing(&database, &workspace.id, &target).await
        };
        assert_eq!(
            titles(&referencing(CanvasTarget::Note(note_id.into())).await?),
            ["First", "Overview"]
        );
        assert_eq!(
            titles(&referencing(CanvasTarget::Canvas(first_id.into())).await?),
            ["Overview"]
        );
        assert_eq!(
            titles(&referencing(CanvasTarget::Attachment(image.id.clone())).await?),
            ["Overview"]
        );
        assert!(
            referencing(CanvasTarget::Canvas(overview_id.into()))
                .await?
                .is_empty()
        );

        canvases::save(
            &database,
            &workspace.id,
            first_id,
            1,
            "First",
            &content(vec![]),
        )
        .await?;
        assert_eq!(
            titles(&referencing(CanvasTarget::Note(note_id.into())).await?),
            ["Overview"]
        );
        history::restore(&database, &workspace.id, first_id, 1, 2).await?;
        assert_eq!(
            titles(&referencing(CanvasTarget::Note(note_id.into())).await?),
            ["First", "Overview"]
        );

        canvases::delete(&database, &workspace.id, overview_id).await?;
        assert_eq!(
            titles(&referencing(CanvasTarget::Note(note_id.into())).await?),
            ["First"]
        );
        canvases::restore(&database, &workspace.id, overview_id).await?;
        assert_eq!(
            referencing(CanvasTarget::Note(note_id.into())).await?.len(),
            2
        );

        canvases::delete(&database, &workspace.id, overview_id).await?;
        canvases::purge(&database, &workspace.id, overview_id).await?;
        assert_eq!(reference_count(&database, overview_id).await?, 0);
        assert!(
            referencing(CanvasTarget::Canvas(first_id.into()))
                .await?
                .is_empty()
        );
        Ok(())
    })
}

#[test]
fn reports_nodes_whose_targets_are_unavailable() -> Result<(), Box<dyn Error>> {
    run(async |database, store, directory| {
        let workspace = workspaces::create(&database, "Research").await?;
        let other = workspaces::create(&database, "Other").await?;
        let archive = folders::create(&database, &workspace.id, None, "Archive").await?;
        let kept = documents::create(&database, &workspace.id, None, "Kept", "").await?;
        let trashed = documents::create(&database, &workspace.id, None, "Trashed", "").await?;
        let hidden =
            documents::create(&database, &workspace.id, Some(&archive.id), "Hidden", "").await?;
        let foreign = documents::create(&database, &other.id, None, "Foreign", "").await?;
        let source = directory.join("photo.jpg");
        fs::write(&source, b"jpg")?;
        let deleted_image = attachments::attach(&database, &store, &workspace.id, &source).await?;
        let old_board =
            canvases::create(&database, &workspace.id, None, "Old", &content(vec![])).await?;

        let canvas = canvases::create(
            &database,
            &workspace.id,
            None,
            "Board",
            &content(vec![
                note_node("kept", &kept.summary.id),
                note_node("trashed", &trashed.summary.id),
                note_node("hidden", &hidden.summary.id),
                note_node("foreign", &foreign.summary.id),
                note_node("missing", "no-such-note"),
                node(
                    "image",
                    NodeContent::Attachment {
                        attachment_id: deleted_image.id.clone(),
                    },
                ),
                node(
                    "gone",
                    NodeContent::Attachment {
                        attachment_id: "no-such-file".into(),
                    },
                ),
                node(
                    "frame",
                    NodeContent::Group {
                        label: Some("Frame".into()),
                        background: Some("no-such-background".into()),
                        background_style: None,
                    },
                ),
                node(
                    "old",
                    NodeContent::Canvas {
                        canvas_id: old_board.summary.id.clone(),
                    },
                ),
                node(
                    "text",
                    NodeContent::Text {
                        text: "Idea".into(),
                    },
                ),
            ]),
        )
        .await?;
        let canvas_id = canvas.summary.id.as_str();
        documents::delete(&database, &workspace.id, &trashed.summary.id).await?;
        folders::delete(&database, &workspace.id, &archive.id).await?;
        attachments::delete(&database, &workspace.id, &deleted_image.id).await?;
        canvases::delete(&database, &workspace.id, &old_board.summary.id).await?;

        let read = canvases::get(&database, &workspace.id, canvas_id).await?;
        assert_eq!(
            read.unavailable_node_ids,
            [
                "foreign", "frame", "gone", "hidden", "missing", "old", "trashed"
            ]
        );

        documents::restore(&database, &workspace.id, &trashed.summary.id).await?;
        canvases::restore(&database, &workspace.id, &old_board.summary.id).await?;
        documents::save(&database, &workspace.id, &kept.summary.id, 1, "Renamed", "").await?;
        documents::move_to(&database, &workspace.id, &kept.summary.id, None).await?;
        let read = canvases::get(&database, &workspace.id, canvas_id).await?;
        assert_eq!(read.summary.revision, 1);
        assert_eq!(read.content, canvas.content);
        assert_eq!(
            read.unavailable_node_ids,
            ["foreign", "frame", "gone", "hidden", "missing"]
        );
        Ok(())
    })
}

#[test]
fn keeps_attachments_used_by_canvas_revisions_available() -> Result<(), Box<dyn Error>> {
    run(async |database, store, directory| {
        let workspace = workspaces::create(&database, "Research").await?;
        let source = directory.join("diagram.png");
        fs::write(&source, b"diagram")?;
        let node_image = attachments::attach(&database, &store, &workspace.id, &source).await?;
        let background = attachments::attach(&database, &store, &workspace.id, &source).await?;
        let unused = attachments::attach(&database, &store, &workspace.id, &source).await?;

        let canvas = canvases::create(
            &database,
            &workspace.id,
            None,
            "Board",
            &content(vec![
                node(
                    "image",
                    NodeContent::Attachment {
                        attachment_id: node_image.id.clone(),
                    },
                ),
                node(
                    "frame",
                    NodeContent::Group {
                        label: None,
                        background: Some(background.id.clone()),
                        background_style: Some(BackgroundStyle::Repeat),
                    },
                ),
            ]),
        )
        .await?;
        let canvas_id = canvas.summary.id.as_str();
        canvases::save(
            &database,
            &workspace.id,
            canvas_id,
            1,
            "Board",
            &content(vec![]),
        )
        .await?;

        for attachment in [&node_image, &background, &unused] {
            attachments::delete(&database, &workspace.id, &attachment.id).await?;
        }
        for attachment in [&node_image, &background] {
            let file = attachments::open(&database, &store, &workspace.id, &attachment.id).await?;
            assert_eq!(fs::read(&file.path)?, b"diagram");
            assert!(matches!(
                attachments::purge(&database, &store, &workspace.id, &attachment.id).await,
                Err(AttachmentError::InUse)
            ));
        }
        assert!(matches!(
            attachments::open(&database, &store, &workspace.id, &unused.id).await,
            Err(AttachmentError::AttachmentNotFound)
        ));
        attachments::purge(&database, &store, &workspace.id, &unused.id).await?;

        canvases::delete(&database, &workspace.id, canvas_id).await?;
        let read_trashed =
            attachments::open(&database, &store, &workspace.id, &node_image.id).await;
        assert!(
            read_trashed.is_ok(),
            "a trashed canvas still keeps its references"
        );
        canvases::purge(&database, &workspace.id, canvas_id).await?;
        for attachment in [&node_image, &background] {
            attachments::purge(&database, &store, &workspace.id, &attachment.id).await?;
        }
        Ok(())
    })
}

#[test]
fn indexes_existing_canvases_when_upgrading() -> Result<(), Box<dyn Error>> {
    let directory = tempfile::tempdir()?;
    tokio::runtime::Builder::new_current_thread()
        .build()?
        .block_on(async {
            let path = directory.path().join("notium.db");
            let database = open_local(path.to_str().ok_or("non-UTF-8 test path")?).await?;
            let connection = database.connect()?;
            for sql in [
                include_str!("../../db/migrations/0001_initialize.sql"),
                include_str!("../../db/migrations/0002_workspaces_and_folders.sql"),
                include_str!("../../db/migrations/0003_documents_and_revisions.sql"),
                include_str!("../../db/migrations/0004_document_links.sql"),
                include_str!("../../db/migrations/0005_attachments.sql"),
                include_str!("../../db/migrations/0006_utc_timestamps.sql"),
                include_str!("../../db/migrations/0007_preferences.sql"),
                include_str!("../../db/migrations/0008_canvases.sql"),
                include_str!("../../db/migrations/0009_search.sql"),
            ] {
                connection.execute_batch(sql).await?;
            }
            connection
                .execute_batch(
                    r#"INSERT INTO schema_migrations (version) VALUES (1), (2), (3), (4), (5), (6), (7), (8), (9);
                     INSERT INTO workspaces (id, name, created_at) VALUES ('w', 'Workspace', '2026-01-01T00:00:00.000Z');
                     INSERT INTO documents (id, workspace_id, current_revision) VALUES ('n', 'w', 1);
                     INSERT INTO document_revisions (document_id, revision, title, markdown) VALUES ('n', 1, 'Plan', '');
                     INSERT INTO canvases (id, workspace_id, current_revision) VALUES ('c', 'w', 1);
                     INSERT INTO canvas_revisions (canvas_id, revision, title, content)
                        VALUES ('c', 1, 'Board', '{"nodes":[{"id":"a","x":0,"y":0,"width":10,"height":10,"color":null,"content":{"type":"note","noteId":"n","subpath":null}}],"edges":[]}');"#,
                )
                .await?;
            drop(connection);
            drop(database);

            let database = initialize(directory.path()).await?;
            let canvases =
                canvases::referencing(&database, "w", &CanvasTarget::Note("n".into())).await?;
            assert_eq!(titles(&canvases), ["Board"]);
            Ok(())
        })
}
