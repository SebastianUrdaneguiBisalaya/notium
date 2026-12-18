use std::error::Error;

use notium_core::{
    Database,
    attachments::AttachmentStore,
    canvases::{self, CanvasContent, CanvasEdge, CanvasNode, NodeContent},
    documents::{self, history},
    initialize,
    search::{SearchError, SearchItemKind, SearchPart, SearchResult, search},
    workspaces::{self, folders},
};
use notium_db::open_local;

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

fn board() -> CanvasContent {
    CanvasContent {
        nodes: vec![
            node(
                "card",
                NodeContent::Text {
                    text: "Draft the **roadmap** for 2027".into(),
                },
            ),
            node(
                "frame",
                NodeContent::Group {
                    label: Some("Café planning".into()),
                    background: None,
                    background_style: None,
                },
            ),
            node(
                "site",
                NodeContent::Link {
                    url: "https://example.com/roadmap".into(),
                },
            ),
        ],
        edges: vec![CanvasEdge {
            id: "edge".into(),
            from_node: "card".into(),
            from_side: None,
            from_end: None,
            to_node: "frame".into(),
            to_side: None,
            to_end: None,
            label: Some("depends on budget".into()),
            color: None,
        }],
    }
}

fn ids(results: &[SearchResult]) -> Vec<&str> {
    results.iter().map(|result| result.title.as_str()).collect()
}

async fn entry_count(database: &Database) -> Result<i64, Box<dyn Error>> {
    let connection = database.connect()?;
    let mut rows = connection
        .query("SELECT COUNT(*) FROM search_entries", ())
        .await?;
    Ok(rows.next().await?.ok_or("no count")?.get::<i64>(0)?)
}

#[test]
fn finds_notes_and_canvases_and_reports_where_they_matched() -> Result<(), Box<dyn Error>> {
    run(async |database| {
        let workspace = workspaces::create(&database, "Research").await?;
        let projects = folders::create(&database, &workspace.id, None, "Projects").await?;
        let note = documents::create(
            &database,
            &workspace.id,
            Some(&projects.id),
            "Meeting notes",
            "We discussed the ROADMAP at the café.",
        )
        .await?;
        let canvas = canvases::create(&database, &workspace.id, None, "Board", &board()).await?;

        let results = search(&database, &workspace.id, "roadmap", None).await?;
        assert_eq!(results.len(), 2);
        let note_result = results
            .iter()
            .find(|result| result.kind == SearchItemKind::Note)
            .ok_or("note missing")?;
        assert_eq!(note_result.id, note.summary.id);
        assert_eq!(note_result.folder_id.as_deref(), Some(projects.id.as_str()));
        assert_eq!(note_result.matches, [SearchPart::Content]);
        let canvas_result = results
            .iter()
            .find(|result| result.kind == SearchItemKind::Canvas)
            .ok_or("canvas missing")?;
        assert_eq!(canvas_result.id, canvas.summary.id);
        assert_eq!(canvas_result.matches, [SearchPart::Node("card".into())]);

        let cafe = search(&database, &workspace.id, "CAFE", None).await?;
        assert_eq!(ids(&cafe), ["Board", "Meeting notes"]);
        assert_eq!(cafe[0].matches, [SearchPart::Node("frame".into())]);
        let edge = search(&database, &workspace.id, "budget", None).await?;
        assert_eq!(edge[0].matches, [SearchPart::Edge("edge".into())]);

        let both = search(&database, &workspace.id, "meeting café", None).await?;
        assert_eq!(ids(&both), ["Meeting notes"]);
        assert_eq!(both[0].matches, [SearchPart::Title, SearchPart::Content]);

        assert!(
            search(&database, &workspace.id, "example", None)
                .await?
                .is_empty()
        );
        assert!(
            search(&database, &workspace.id, "roadmap missing", None)
                .await?
                .is_empty()
        );
        assert!(
            search(&database, &workspace.id, "   ", None)
                .await?
                .is_empty()
        );
        assert!(
            search(&database, &workspace.id, "%", None)
                .await?
                .is_empty()
        );
        Ok(())
    })
}

#[test]
fn ranks_title_matches_first_and_limits_results() -> Result<(), Box<dyn Error>> {
    run(async |database| {
        let workspace = workspaces::create(&database, "Research").await?;
        documents::create(&database, &workspace.id, None, "Notes", "plan for later").await?;
        documents::create(&database, &workspace.id, None, "Airplanes", "").await?;
        documents::create(&database, &workspace.id, None, "Weekly plan", "").await?;
        documents::create(&database, &workspace.id, None, "Plan", "").await?;

        let results = search(&database, &workspace.id, "plan", None).await?;
        assert_eq!(ids(&results), ["Plan", "Weekly plan", "Airplanes", "Notes"]);
        let limited = search(&database, &workspace.id, "plan", Some(2)).await?;
        assert_eq!(ids(&limited), ["Plan", "Weekly plan"]);
        Ok(())
    })
}

#[test]
fn keeps_the_index_current_through_edits_and_link_rewrites() -> Result<(), Box<dyn Error>> {
    run(async |database| {
        let workspace = workspaces::create(&database, "Research").await?;
        let target = documents::create(&database, &workspace.id, None, "Plan", "").await?;
        let source =
            documents::create(&database, &workspace.id, None, "Index", "See [[Plan]].").await?;

        let target_id = target.summary.id.as_str();
        documents::save(&database, &workspace.id, target_id, 1, "Roadmap", "budget").await?;
        let renamed = search(&database, &workspace.id, "roadmap", None).await?;
        assert_eq!(ids(&renamed), ["Roadmap", "Index"]);
        assert_eq!(renamed[1].id, source.summary.id);
        assert!(
            search(&database, &workspace.id, "plan", None)
                .await?
                .is_empty()
        );

        history::restore(&database, &workspace.id, target_id, 1, 2).await?;
        assert!(
            search(&database, &workspace.id, "budget", None)
                .await?
                .is_empty()
        );
        assert_eq!(
            ids(&search(&database, &workspace.id, "plan", None).await?),
            ["Plan", "Index"]
        );

        let canvas = canvases::create(&database, &workspace.id, None, "Board", &board()).await?;
        let canvas_id = canvas.summary.id.as_str();
        let mut edited = board();
        edited.nodes[0].content = NodeContent::Text {
            text: "Hire a designer".into(),
        };
        canvases::save(&database, &workspace.id, canvas_id, 1, "Hiring", &edited).await?;
        assert!(
            search(&database, &workspace.id, "2027", None)
                .await?
                .is_empty()
        );
        let hiring = search(&database, &workspace.id, "designer", None).await?;
        assert_eq!(ids(&hiring), ["Hiring"]);
        canvases::history::restore(&database, &workspace.id, canvas_id, 1, 2).await?;
        assert_eq!(
            ids(&search(&database, &workspace.id, "2027", None).await?),
            ["Board"]
        );
        Ok(())
    })
}

#[test]
fn hides_trashed_items_and_removes_permanently_deleted_ones() -> Result<(), Box<dyn Error>> {
    run(async |database| {
        let workspace = workspaces::create(&database, "Research").await?;
        let folder = folders::create(&database, &workspace.id, None, "Archive").await?;
        let note =
            documents::create(&database, &workspace.id, Some(&folder.id), "Roadmap", "").await?;
        let canvas = canvases::create(
            &database,
            &workspace.id,
            Some(&folder.id),
            "Board",
            &board(),
        )
        .await?;
        let found = async || -> Result<usize, Box<dyn Error>> {
            Ok(search(&database, &workspace.id, "roadmap", None)
                .await?
                .len())
        };
        assert_eq!(found().await?, 2);

        documents::delete(&database, &workspace.id, &note.summary.id).await?;
        assert_eq!(found().await?, 1);
        documents::restore(&database, &workspace.id, &note.summary.id).await?;
        canvases::delete(&database, &workspace.id, &canvas.summary.id).await?;
        assert_eq!(found().await?, 1);
        canvases::restore(&database, &workspace.id, &canvas.summary.id).await?;

        folders::delete(&database, &workspace.id, &folder.id).await?;
        assert_eq!(found().await?, 0);
        folders::restore(&database, &workspace.id, &folder.id).await?;
        assert_eq!(found().await?, 2);
        documents::move_to(&database, &workspace.id, &note.summary.id, None).await?;
        assert_eq!(found().await?, 2);

        workspaces::delete(&database, &workspace.id).await?;
        assert!(matches!(
            search(&database, &workspace.id, "roadmap", None).await,
            Err(SearchError::WorkspaceNotFound)
        ));
        workspaces::restore(&database, &workspace.id).await?;

        documents::delete(&database, &workspace.id, &note.summary.id).await?;
        documents::purge(&database, &workspace.id, &note.summary.id).await?;
        folders::delete(&database, &workspace.id, &folder.id).await?;
        folders::purge(&database, &workspace.id, &folder.id).await?;
        assert_eq!(entry_count(&database).await?, 0);

        documents::create(&database, &workspace.id, None, "Kept", "roadmap").await?;
        workspaces::delete(&database, &workspace.id).await?;
        let attachments = tempfile::tempdir()?;
        let store = AttachmentStore::new(attachments.path())?;
        workspaces::purge(&database, &store, &workspace.id).await?;
        assert_eq!(entry_count(&database).await?, 0);
        Ok(())
    })
}

#[test]
fn indexes_existing_notes_and_canvases_when_upgrading() -> Result<(), Box<dyn Error>> {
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
            ] {
                connection.execute_batch(sql).await?;
            }
            connection
                .execute_batch(
                    r#"INSERT INTO schema_migrations (version) VALUES (1), (2), (3), (4), (5), (6), (7), (8);
                     INSERT INTO workspaces (id, name, created_at) VALUES ('w', 'Workspace', '2026-01-01T00:00:00.000Z');
                     INSERT INTO documents (id, workspace_id, current_revision) VALUES ('n', 'w', 2);
                     INSERT INTO document_revisions (document_id, revision, title, markdown)
                        VALUES ('n', 1, 'Old title', 'forgotten'), ('n', 2, 'Résumé', 'Current text');
                     INSERT INTO canvases (id, workspace_id, current_revision) VALUES ('c', 'w', 1);
                     INSERT INTO canvas_revisions (canvas_id, revision, title, content)
                        VALUES ('c', 1, 'Board', '{"nodes":[{"id":"a","x":0,"y":0,"width":10,"height":10,"color":null,"content":{"type":"text","text":"resume ideas"}}],"edges":[]}');"#,
                )
                .await?;
            drop(connection);
            drop(database);

            let database = initialize(directory.path()).await?;
            let results = search(&database, "w", "resume", None).await?;
            assert_eq!(ids(&results), ["Résumé", "Board"]);
            assert!(search(&database, "w", "forgotten", None).await?.is_empty());
            Ok(())
        })
}
