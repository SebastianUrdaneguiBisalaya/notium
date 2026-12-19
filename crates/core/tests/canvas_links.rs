use std::error::Error;

use notium_core::{
    Database,
    canvases::{
        self, Canvas, CanvasContent, CanvasEdge, CanvasError, CanvasNode, NodeContent,
        cards::convert_card,
    },
    documents, initialize,
    links::{self, GraphNodeKind, ItemLink, LinkItemKind, LinkStatus},
    workspaces::{self, folders},
};

fn run(
    test: impl AsyncFnOnce(Database) -> Result<(), Box<dyn Error>>,
) -> Result<(), Box<dyn Error>> {
    let directory = tempfile::tempdir()?;
    tokio::runtime::Builder::new_current_thread()
        .enable_time()
        .build()?
        .block_on(async {
            let database = initialize(&directory.path().join("app-data")).await?;
            test(database).await
        })
}

fn node(id: &str, x: i32, content: NodeContent) -> CanvasNode {
    CanvasNode {
        scale: None,
        id: id.into(),
        x,
        y: 40,
        width: 240,
        height: 120,
        color: None,
        content,
    }
}

fn text(id: &str, text: &str) -> CanvasNode {
    node(id, 0, NodeContent::Text { text: text.into() })
}

fn card_text(canvas: &Canvas, node_id: &str) -> Option<String> {
    canvas
        .content
        .nodes
        .iter()
        .find_map(|node| match &node.content {
            NodeContent::Text { text } if node.id == node_id => Some(text.clone()),
            _ => None,
        })
}

fn sources(links: &[ItemLink]) -> Vec<(LinkItemKind, &str, Option<&str>)> {
    links
        .iter()
        .map(|link| {
            (
                link.source_kind,
                link.source_id.as_str(),
                link.node_id.as_deref(),
            )
        })
        .collect()
}

#[test]
fn indexes_and_preserves_links_in_text_cards() -> Result<(), Box<dyn Error>> {
    run(async |database| {
        let workspace = workspaces::create(&database, "Studio").await?;
        let id = workspace.id.as_str();
        let projects = folders::create(&database, id, None, "Projects").await?;
        let archive = folders::create(&database, id, None, "Archive").await?;
        let plan = documents::create(&database, id, None, "Plan", "").await?;
        let spec = documents::create(&database, id, None, "Spec", "").await?;
        let board = canvases::create(
            &database,
            id,
            Some(&projects.id),
            "Board",
            &CanvasContent {
                nodes: vec![
                    text("ideas", "See [[Plan]] and [the spec](../Spec.md#goals)."),
                    text("todo", "[[Missing]]"),
                    node(
                        "plan",
                        200,
                        NodeContent::Note {
                            note_id: plan.summary.id.clone(),
                            subpath: None,
                        },
                    ),
                ],
                edges: vec![],
            },
        )
        .await?;
        let board_id = board.summary.id.as_str();

        let backlinks = links::document_links(&database, id, &plan.summary.id).await?;
        assert_eq!(
            sources(&backlinks.incoming),
            [(LinkItemKind::Canvas, board_id, Some("ideas"))]
        );
        let outgoing = links::canvas_links(&database, id, board_id).await?.outgoing;
        let statuses: Vec<_> = outgoing
            .iter()
            .map(|link| {
                (
                    link.node_id.as_deref(),
                    link.target_id.as_deref(),
                    &link.status,
                )
            })
            .collect();
        assert_eq!(
            statuses,
            [
                (
                    Some("ideas"),
                    Some(plan.summary.id.as_str()),
                    &LinkStatus::Resolved
                ),
                (
                    Some("ideas"),
                    Some(spec.summary.id.as_str()),
                    &LinkStatus::Resolved
                ),
                (Some("todo"), None, &LinkStatus::Unresolved),
            ]
        );
        assert_eq!(outgoing[0].target_kind, Some(LinkItemKind::Note));

        let graph = links::workspace_graph(&database, id).await?;
        assert!(
            graph
                .nodes
                .iter()
                .any(|node| node.id == board_id && node.kind == GraphNodeKind::Canvas)
        );
        let edges: Vec<_> = graph
            .edges
            .iter()
            .filter(|edge| edge.source_id == board_id)
            .map(|edge| edge.target_id.as_str())
            .collect();
        assert_eq!(edges.len(), 2);
        assert!(edges.contains(&plan.summary.id.as_str()));

        // Renaming a note rewrites the card in a new canvas revision.
        documents::save(&database, id, &plan.summary.id, 1, "Roadmap", "").await?;
        let board = canvases::get(&database, id, board_id).await?;
        assert_eq!(board.summary.revision, 2);
        assert_eq!(
            card_text(&board, "ideas").as_deref(),
            Some("See [[/Roadmap]] and [the spec](../Spec.md#goals).")
        );

        // Moving a note rewrites relative paths from the canvas's folder.
        documents::move_to(&database, id, &spec.summary.id, Some(&archive.id)).await?;
        let board = canvases::get(&database, id, board_id).await?;
        assert_eq!(board.summary.revision, 3);
        assert_eq!(
            card_text(&board, "ideas").as_deref(),
            Some("See [[/Roadmap]] and [the spec](../Archive/Spec.md#goals).")
        );

        // Moving the canvas keeps its own relative links working.
        canvases::move_to(&database, id, board_id, None).await?;
        let board = canvases::get(&database, id, board_id).await?;
        assert_eq!(
            card_text(&board, "ideas").as_deref(),
            Some("See [[/Roadmap]] and [the spec](Archive/Spec.md#goals).")
        );

        // Trashed canvases are not link sources; restored ones are again.
        canvases::delete(&database, id, board_id).await?;
        assert!(
            links::document_links(&database, id, &plan.summary.id)
                .await?
                .incoming
                .is_empty()
        );
        canvases::restore(&database, id, board_id).await?;
        assert_eq!(
            links::document_links(&database, id, &plan.summary.id)
                .await?
                .incoming
                .len(),
            1
        );
        canvases::delete(&database, id, board_id).await?;
        canvases::purge(&database, id, board_id).await?;
        assert!(
            links::document_links(&database, id, &plan.summary.id)
                .await?
                .incoming
                .is_empty()
        );
        Ok(())
    })
}

#[test]
fn resolves_links_to_canvases_by_title_and_path() -> Result<(), Box<dyn Error>> {
    run(async |database| {
        let workspace = workspaces::create(&database, "Studio").await?;
        let id = workspace.id.as_str();
        let projects = folders::create(&database, id, None, "Projects").await?;
        let board = canvases::create(
            &database,
            id,
            Some(&projects.id),
            "Board",
            &CanvasContent::default(),
        )
        .await?;
        let board_id = board.summary.id.as_str();
        let note = documents::create(
            &database,
            id,
            None,
            "Index",
            "[[Board.canvas]] [board](Projects/Board.canvas) [[Projects/Board.canvas]] [[Board]]\n",
        )
        .await?;
        let other = canvases::create(
            &database,
            id,
            None,
            "Other",
            &CanvasContent {
                nodes: vec![text("card", "[[Board.canvas|the board]]")],
                edges: vec![],
            },
        )
        .await?;

        let outgoing = links::document_links(&database, id, &note.summary.id)
            .await?
            .outgoing;
        let targets: Vec<_> = outgoing
            .iter()
            .map(|link| (link.target_kind, link.target_id.as_deref()))
            .collect();
        assert_eq!(
            targets,
            [
                (Some(LinkItemKind::Canvas), Some(board_id)),
                (Some(LinkItemKind::Canvas), Some(board_id)),
                (Some(LinkItemKind::Canvas), Some(board_id)),
                (None, None),
            ]
        );
        let backlinks = links::canvas_links(&database, id, board_id).await?.incoming;
        let mut found = sources(&backlinks);
        found.sort_unstable_by_key(|&(kind, id, node)| (kind == LinkItemKind::Canvas, id, node));
        let mut expected = vec![
            (LinkItemKind::Note, note.summary.id.as_str(), None),
            (LinkItemKind::Note, note.summary.id.as_str(), None),
            (LinkItemKind::Note, note.summary.id.as_str(), None),
            (
                LinkItemKind::Canvas,
                other.summary.id.as_str(),
                Some("card"),
            ),
        ];
        expected.sort_unstable_by_key(|&(kind, id, node)| (kind == LinkItemKind::Canvas, id, node));
        assert_eq!(found, expected);
        let graph = links::workspace_graph(&database, id).await?;
        assert!(
            graph
                .edges
                .iter()
                .any(|edge| edge.source_id == note.summary.id && edge.target_id == board_id)
        );

        // Renaming the canvas rewrites links to it in notes and canvases.
        canvases::save(
            &database,
            id,
            board_id,
            1,
            "Plan board",
            &CanvasContent::default(),
        )
        .await?;
        assert_eq!(
            documents::get(&database, id, &note.summary.id)
                .await?
                .markdown,
            "[[/Projects/Plan board.canvas]] [board](Projects/Plan%20board.canvas) \
             [[/Projects/Plan board.canvas]] [[Board]]\n"
        );
        let other = canvases::get(&database, id, &other.summary.id).await?;
        assert_eq!(
            card_text(&other, "card").as_deref(),
            Some("[[/Projects/Plan board.canvas|the board]]")
        );
        assert_eq!(
            links::canvas_links(&database, id, board_id)
                .await?
                .incoming
                .len(),
            4
        );
        Ok(())
    })
}

#[test]
fn converts_text_cards_into_notes() -> Result<(), Box<dyn Error>> {
    run(async |database| {
        let workspace = workspaces::create(&database, "Studio").await?;
        let id = workspace.id.as_str();
        let projects = folders::create(&database, id, None, "Projects").await?;
        let plan = documents::create(&database, id, None, "Plan", "").await?;
        let content = CanvasContent {
            nodes: vec![
                node(
                    "idea",
                    -80,
                    NodeContent::Text {
                        text: "# Idea\nBased on [[Plan]].".into(),
                    },
                ),
                node(
                    "link",
                    300,
                    NodeContent::Link {
                        url: "https://example.com".into(),
                    },
                ),
            ],
            edges: vec![CanvasEdge {
                id: "edge".into(),
                from_node: "idea".into(),
                from_side: None,
                from_end: None,
                to_node: "link".into(),
                to_side: None,
                to_end: None,
                label: Some("cites".into()),
                color: None,
            }],
        };
        let board = canvases::create(&database, id, Some(&projects.id), "Board", &content).await?;
        let board_id = board.summary.id.as_str();

        assert!(matches!(
            convert_card(&database, id, board_id, "idea", 2, "Idea").await,
            Err(CanvasError::RevisionConflict(1))
        ));
        assert!(matches!(
            convert_card(&database, id, board_id, "link", 1, "Link").await,
            Err(CanvasError::CardNotFound)
        ));
        assert!(matches!(
            convert_card(&database, id, board_id, "missing", 1, "Missing").await,
            Err(CanvasError::CardNotFound)
        ));
        assert!(matches!(
            convert_card(&database, id, board_id, "idea", 1, "  ").await,
            Err(CanvasError::InvalidTitle)
        ));
        assert_eq!(
            documents::list(&database, id, workspaces::LibraryView::Active)
                .await?
                .len(),
            1
        );

        let converted = convert_card(&database, id, board_id, "idea", 1, "Idea").await?;
        let note = converted.document;
        assert_eq!(note.summary.title, "Idea");
        assert_eq!(note.markdown, "# Idea\nBased on [[Plan]].");
        assert_eq!(
            note.summary.folder_id.as_deref(),
            Some(projects.id.as_str())
        );

        let canvas = converted.canvas;
        assert_eq!(canvas.summary.revision, 2);
        let mut expected = content;
        expected.nodes[0].content = NodeContent::Note {
            note_id: note.summary.id.clone(),
            subpath: None,
        };
        assert_eq!(canvas.content, expected);
        assert!(canvas.unavailable_node_ids.is_empty());

        // The card's links now come from the note.
        let backlinks = links::document_links(&database, id, &plan.summary.id).await?;
        assert_eq!(
            sources(&backlinks.incoming),
            [(LinkItemKind::Note, note.summary.id.as_str(), None)]
        );
        assert_eq!(
            canvases::referencing(
                &database,
                id,
                &canvases::CanvasTarget::Note(note.summary.id.clone())
            )
            .await?
            .len(),
            1
        );
        Ok(())
    })
}

#[test]
fn exports_links_to_canvases_and_in_text_cards() -> Result<(), Box<dyn Error>> {
    let directory = tempfile::tempdir()?;
    let app_data = directory.path().join("app-data");
    let exports = directory.path().join("exports");
    std::fs::create_dir(&exports)?;
    tokio::runtime::Builder::new_current_thread()
        .enable_time()
        .build()?
        .block_on(async {
            let database = initialize(&app_data).await?;
            let store = notium_core::attachments::AttachmentStore::new(&app_data)?;
            let workspace = workspaces::create(&database, "Studio").await?;
            let id = workspace.id.as_str();
            let projects = folders::create(&database, id, None, "Projects").await?;
            documents::create(&database, id, None, "Plan", "").await?;
            documents::create(&database, id, None, "Index", "[[Board.canvas]]\n").await?;
            canvases::create(
                &database,
                id,
                Some(&projects.id),
                "Board",
                &CanvasContent {
                    nodes: vec![text("card", "Read [[Plan]].")],
                    edges: vec![],
                },
            )
            .await?;

            notium_core::export::export_workspace(&database, &store, id, &exports).await?;
            let root = exports.join("Studio");
            assert_eq!(
                std::fs::read_to_string(root.join("Index.md"))?,
                "[Board.canvas](Projects/Board.canvas)\n"
            );
            assert!(
                std::fs::read_to_string(root.join("Projects/Board.canvas"))?
                    .contains(r#""text": "Read [Plan](../Plan.md).""#)
            );
            Ok(())
        })
}
