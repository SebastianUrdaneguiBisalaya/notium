use std::{error::Error, fs, path::Path};

use notium_core::{
    Database,
    attachments::{self, AttachmentStore},
    canvases::{
        self, BackgroundStyle, CanvasColor, CanvasContent, CanvasEdge, CanvasError, CanvasNode,
        EdgeEnd, NodeContent, NodeSide, import::import_canvas,
    },
    documents,
    export::{self, ExportError},
    initialize,
    workspaces::{self, LibraryView, folders},
};
use serde_json::{Value, json};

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
        id: id.into(),
        x: 10,
        y: -20,
        width: 200,
        height: 100,
        color: None,
        content,
    }
}

fn entries(directory: &Path) -> Result<Vec<String>, Box<dyn Error>> {
    let mut names = Vec::new();
    for entry in fs::read_dir(directory)? {
        names.push(entry?.file_name().to_string_lossy().into_owned());
    }
    names.sort();
    Ok(names)
}

fn read_json(path: &Path) -> Result<Value, Box<dyn Error>> {
    Ok(serde_json::from_str(&fs::read_to_string(path)?)?)
}

/// The `file` of each file node and the `background` of each group, by node ID.
fn paths(canvas: &Value) -> Vec<(String, String)> {
    canvas["nodes"]
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(|node| {
            let path = node.get("file").or_else(|| node.get("background"))?;
            Some((node["id"].as_str()?.to_owned(), path.as_str()?.to_owned()))
        })
        .collect()
}

fn owned(pairs: &[(&str, &str)]) -> Vec<(String, String)> {
    pairs
        .iter()
        .map(|(left, right)| ((*left).to_owned(), (*right).to_owned()))
        .collect()
}

#[test]
fn exports_canvases_as_json_canvas_files() -> Result<(), Box<dyn Error>> {
    run(async |database, store, root| {
        let exports = root.join("exports");
        fs::create_dir(&exports)?;
        let diagram = root.join("diagram.png");
        fs::write(&diagram, [0x89, b'P', b'N', b'G'])?;

        let workspace = workspaces::create(&database, "Studio").await?;
        let id = workspace.id.as_str();
        let projects = folders::create(&database, id, None, "Projects").await?;
        let image = attachments::attach(&database, &store, id, &diagram).await?;
        let plan =
            documents::create(&database, id, Some(&projects.id), "Plan", "# Goals\n").await?;
        let index = documents::create(&database, id, None, "Index", "Start\n").await?;
        let trashed = documents::create(&database, id, None, "Trashed", "").await?;
        documents::delete(&database, id, &trashed.summary.id).await?;
        let ideas = canvases::create(
            &database,
            id,
            None,
            "Ideas",
            &CanvasContent {
                nodes: vec![node(
                    "index",
                    NodeContent::Note {
                        note_id: index.summary.id.clone(),
                        subpath: None,
                    },
                )],
                edges: vec![],
            },
        )
        .await?;
        let board_content = CanvasContent {
            nodes: vec![
                node(
                    "frame",
                    NodeContent::Group {
                        label: Some("Sprint".into()),
                        background: Some(image.id.clone()),
                        background_style: Some(BackgroundStyle::Ratio),
                    },
                ),
                CanvasNode {
                    color: Some(CanvasColor("4".into())),
                    ..node(
                        "card",
                        NodeContent::Text {
                            text: "Why?".into(),
                        },
                    )
                },
                node(
                    "plan",
                    NodeContent::Note {
                        note_id: plan.summary.id.clone(),
                        subpath: Some("#Goals".into()),
                    },
                ),
                node(
                    "image",
                    NodeContent::Attachment {
                        attachment_id: image.id.clone(),
                    },
                ),
                node(
                    "ideas",
                    NodeContent::Canvas {
                        canvas_id: ideas.summary.id.clone(),
                    },
                ),
                node(
                    "gone",
                    NodeContent::Note {
                        note_id: trashed.summary.id.clone(),
                        subpath: None,
                    },
                ),
                node(
                    "site",
                    NodeContent::Link {
                        url: "https://jsoncanvas.org".into(),
                    },
                ),
            ],
            edges: vec![CanvasEdge {
                id: "edge".into(),
                from_node: "card".into(),
                from_side: Some(NodeSide::Bottom),
                from_end: None,
                to_node: "plan".into(),
                to_side: Some(NodeSide::Top),
                to_end: Some(EdgeEnd::Arrow),
                label: Some("answers".into()),
                color: Some(CanvasColor("#00ff00".into())),
            }],
        };
        let board =
            canvases::create(&database, id, Some(&projects.id), "Board", &board_content).await?;

        let summary = export::export_workspace(&database, &store, id, &exports).await?;
        let destination = exports.join("Studio");
        assert_eq!(
            (summary.notes, summary.canvases, summary.attachments),
            (2, 2, 1)
        );
        assert_eq!(
            entries(&destination)?,
            ["Ideas.canvas", "Index.md", "Projects", "attachments"]
        );
        assert_eq!(
            entries(&destination.join("Projects"))?,
            ["Board.canvas", "Plan.md"]
        );
        let exported = read_json(&destination.join("Projects/Board.canvas"))?;
        assert_eq!(
            paths(&exported),
            owned(&[
                ("frame", "attachments/diagram.png"),
                ("plan", "Projects/Plan.md"),
                ("image", "attachments/diagram.png"),
                ("ideas", "Ideas.canvas"),
            ])
        );
        let nodes = &exported["nodes"];
        assert_eq!(nodes[0]["backgroundStyle"], "ratio");
        assert_eq!(
            nodes[1],
            json!({"id": "card", "type": "text", "text": "Why?",
            "x": 10, "y": -20, "width": 200, "height": 100, "color": "4"})
        );
        assert_eq!(nodes[2]["subpath"], "#Goals");
        assert_eq!(nodes[5]["type"], "text");
        assert_eq!(nodes[6]["url"], "https://jsoncanvas.org");
        assert_eq!(
            exported["edges"],
            json!([{"id": "edge", "fromNode": "card", "fromSide": "bottom", "toNode": "plan",
                "toSide": "top", "toEnd": "arrow", "color": "#00ff00", "label": "answers"}])
        );
        assert_eq!(
            paths(&read_json(&destination.join("Ideas.canvas"))?),
            owned(&[("index", "Index.md")])
        );

        let summary =
            export::export_canvas(&database, &store, id, &board.summary.id, &exports).await?;
        let single = exports.join("Board");
        assert_eq!(
            (summary.notes, summary.canvases, summary.attachments),
            (2, 2, 1)
        );
        assert_eq!(
            entries(&single)?,
            [
                "Board.canvas",
                "Ideas.canvas",
                "Index.md",
                "Plan.md",
                "attachments"
            ]
        );
        assert_eq!(
            paths(&read_json(&single.join("Board.canvas"))?),
            owned(&[
                ("frame", "attachments/diagram.png"),
                ("plan", "Plan.md"),
                ("image", "attachments/diagram.png"),
                ("ideas", "Ideas.canvas"),
            ])
        );
        assert_eq!(fs::read_to_string(single.join("Index.md"))?, "Start\n");
        assert_eq!(
            fs::read(single.join("attachments/diagram.png"))?,
            fs::read(&diagram)?
        );

        canvases::delete(&database, id, &ideas.summary.id).await?;
        assert!(matches!(
            export::export_canvas(&database, &store, id, &ideas.summary.id, &exports).await,
            Err(ExportError::CanvasNotFound)
        ));

        // Importing the workspace export restores the references it can resolve.
        let imported = import_canvas(
            &database,
            id,
            None,
            &destination.join("Projects/Board.canvas"),
        )
        .await?;
        assert_eq!(
            (imported.summary.title.as_str(), imported.summary.revision),
            ("Board", 1)
        );
        assert_eq!(imported.summary.folder_id, None);
        let mut expected = board_content;
        expected.nodes[3].content = NodeContent::Text {
            text: "attachments/diagram.png".into(),
        };
        expected.nodes[4].content = NodeContent::Text {
            text: "Ideas.canvas".into(),
        };
        expected.nodes[5].content = NodeContent::Text {
            text: "Unavailable note".into(),
        };
        assert_eq!(imported.content, expected);
        Ok(())
    })
}

#[test]
fn rejects_invalid_canvas_files_without_creating_canvases() -> Result<(), Box<dyn Error>> {
    run(async |database, _store, root| {
        let workspace = workspaces::create(&database, "Studio").await?;
        let id = workspace.id.as_str();
        let folder = folders::create(&database, id, None, "Boards").await?;

        let valid = root.join("Plain.canvas");
        fs::write(
            &valid,
            "\u{feff}{\"nodes\":[{\"id\":\"a\",\"type\":\"file\",\"file\":\"Missing.md\",\
             \"subpath\":\"#Top\",\"x\":0,\"y\":0,\"width\":5,\"height\":5}]}",
        )?;
        let canvas = import_canvas(&database, id, Some(&folder.id), &valid).await?;
        assert_eq!(
            canvas.summary.folder_id.as_deref(),
            Some(folder.id.as_str())
        );
        assert_eq!(
            canvas.content.nodes[0].content,
            NodeContent::Text {
                text: "Missing.md#Top".into()
            }
        );

        let invalid = [
            ("broken.canvas", "{\"nodes\": ["),
            ("array.canvas", "[]"),
            (
                "unknown.canvas",
                r#"{"nodes":[{"id":"a","type":"image","x":0,"y":0,"width":1,"height":1}]}"#,
            ),
            (
                "edge.canvas",
                r#"{"nodes":[],"edges":[{"id":"e","fromNode":"a","toNode":"b"}]}"#,
            ),
            (
                "duplicate.canvas",
                r#"{"nodes":[{"id":"a","type":"text","text":"","x":0,"y":0,"width":1,"height":1},
                    {"id":"a","type":"text","text":"","x":0,"y":0,"width":1,"height":1}]}"#,
            ),
            (
                "size.canvas",
                r#"{"nodes":[{"id":"a","type":"text","text":"","x":0,"y":0,"width":0,"height":1}]}"#,
            ),
        ];
        for (name, contents) in invalid {
            let path = root.join(name);
            fs::write(&path, contents)?;
            assert!(
                matches!(
                    import_canvas(&database, id, None, &path).await,
                    Err(CanvasError::InvalidContent(_))
                ),
                "{name}"
            );
        }
        let other = root.join("board.json");
        fs::write(&other, "{}")?;
        assert!(matches!(
            import_canvas(&database, id, None, &other).await,
            Err(CanvasError::UnsupportedImport)
        ));
        let binary = root.join("binary.canvas");
        fs::write(&binary, [0xff, 0xfe, 0x00])?;
        assert!(matches!(
            import_canvas(&database, id, None, &binary).await,
            Err(CanvasError::UnsupportedImport)
        ));
        assert!(matches!(
            import_canvas(&database, id, None, &root.join("missing.canvas")).await,
            Err(CanvasError::SourceUnavailable(_))
        ));
        assert!(matches!(
            import_canvas(&database, id, Some("missing"), &valid).await,
            Err(CanvasError::LocationUnavailable)
        ));

        let active = canvases::list(&database, id, LibraryView::Active).await?;
        assert_eq!(active.len(), 1);
        assert_eq!(active[0].id, canvas.summary.id);
        Ok(())
    })
}
