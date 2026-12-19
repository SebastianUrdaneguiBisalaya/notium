use std::{collections::HashMap, error::Error, fs, path::Path};

use notium_core::{
    Database,
    attachments::{self, AttachmentStore},
    canvases::{self, CanvasContent, CanvasNode, NodeContent, import::import_canvas},
    documents, export,
    import::{ImportError, import_folder},
    initialize,
    workspaces::{self, LibraryView, folders},
};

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

fn write(root: &Path, path: &str, contents: impl AsRef<[u8]>) -> Result<(), Box<dyn Error>> {
    let path = root.join(path);
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent)?;
    }
    fs::write(path, contents)?;
    Ok(())
}

/// The files in the attachment store, without the staging directory.
fn stored_files(app_data: &Path) -> Result<Vec<String>, Box<dyn Error>> {
    let mut names = Vec::new();
    for entry in fs::read_dir(app_data.join("attachments"))? {
        let name = entry?.file_name().to_string_lossy().into_owned();
        if name != ".staging" {
            names.push(name);
        }
    }
    Ok(names)
}

#[test]
fn reimports_exported_canvases_with_portable_names() -> Result<(), Box<dyn Error>> {
    run(async |database, store, root| {
        let exports = root.join("exports");
        fs::create_dir(&exports)?;
        let image = root.join("my: diagram.png");
        fs::write(&image, b"png")?;

        let workspace = workspaces::create(&database, "Round").await?;
        let id = workspace.id.as_str();
        let plans = folders::create(&database, id, None, "Q1: Plans").await?;
        let goals = documents::create(&database, id, Some(&plans.id), "Goals: 2027", "").await?;
        let attachment = attachments::attach(&database, &store, id, &image).await?;
        let other = canvases::create(
            &database,
            id,
            None,
            "Other: board",
            &CanvasContent::default(),
        )
        .await?;
        let content = CanvasContent {
            nodes: vec![
                node(
                    "goals",
                    NodeContent::Note {
                        note_id: goals.summary.id.clone(),
                        subpath: Some("#Top".into()),
                    },
                ),
                node(
                    "image",
                    NodeContent::Attachment {
                        attachment_id: attachment.id.clone(),
                    },
                ),
                node(
                    "other",
                    NodeContent::Canvas {
                        canvas_id: other.summary.id.clone(),
                    },
                ),
                node(
                    "frame",
                    NodeContent::Group {
                        label: None,
                        background: Some(attachment.id.clone()),
                        background_style: None,
                    },
                ),
            ],
            edges: vec![],
        };
        let board = canvases::create(&database, id, Some(&plans.id), "Board", &content).await?;

        export::export_workspace(&database, &store, id, &exports).await?;
        let exported = exports.join("Round/Q1- Plans/Board.canvas");
        assert!(fs::read_to_string(&exported)?.contains("\"file\": \"Q1- Plans/Goals- 2027.md\""));
        let imported = import_canvas(&database, id, None, &exported).await?;
        assert_eq!(imported.content, content);

        // A canvas export places every file at the top, so file names find them.
        export::export_canvas(&database, &store, id, &board.summary.id, &exports).await?;
        let imported =
            import_canvas(&database, id, None, &exports.join("Board/Board.canvas")).await?;
        assert_eq!(imported.content, content);
        Ok(())
    })
}

#[test]
fn imports_folders_of_notes_canvases_and_attachments() -> Result<(), Box<dyn Error>> {
    run(async |database, store, root| {
        let vault = root.join("vault");
        write(&vault, ".obsidian/app.json", "{}")?;
        write(&vault, ".DS_Store", "")?;
        write(
            &vault,
            "Index.md",
            "\u{feff}[[Projects/Plan]] ![[diagram.png]] ![Report](files/my%20report.pdf#page=2) \
             [web](https://example.com/a.png) [Missing](missing.png)\n",
        )?;
        write(
            &vault,
            "Projects/Plan.md",
            "![Diagram](../assets/diagram.png)\n",
        )?;
        write(&vault, "Projects/Sub.canvas", "{}")?;
        write(&vault, "assets/diagram.png", b"png")?;
        write(&vault, "files/my report.pdf", b"%PDF")?;
        fs::create_dir_all(vault.join("Empty"))?;
        write(
            &vault,
            "Board.canvas",
            r##"{"nodes":[
                {"id":"plan","type":"file","file":"Projects/Plan.md","subpath":"#Goals","x":0,"y":0,"width":10,"height":10},
                {"id":"report","type":"file","file":"files/my report.pdf","x":0,"y":0,"width":10,"height":10},
                {"id":"self","type":"file","file":"Board.canvas","x":0,"y":0,"width":10,"height":10},
                {"id":"sub","type":"file","file":"Projects/Sub.canvas","x":0,"y":0,"width":10,"height":10},
                {"id":"lost","type":"file","file":"Missing.md","x":0,"y":0,"width":10,"height":10},
                {"id":"frame","type":"group","background":"assets/diagram.png","backgroundStyle":"repeat","x":0,"y":0,"width":10,"height":10}
            ]}"##,
        )?;

        let workspace = workspaces::create(&database, "Vault").await?;
        let id = workspace.id.as_str();
        let summary = import_folder(&database, &store, id, None, &vault).await?;
        assert_eq!(
            (
                summary.folders,
                summary.notes,
                summary.canvases,
                summary.attachments
            ),
            (4, 2, 2, 2)
        );

        let folder_list = folders::list(&database, id, LibraryView::Active).await?;
        let mut names: Vec<&str> = folder_list
            .iter()
            .map(|folder| folder.name.as_str())
            .collect();
        names.sort_unstable();
        assert_eq!(names, ["Empty", "Projects", "assets", "files"]);
        let projects = folder_list
            .iter()
            .find(|folder| folder.name == "Projects")
            .map(|folder| folder.id.clone());

        let attachment_ids: HashMap<String, String> =
            attachments::list(&database, id, LibraryView::Active)
                .await?
                .into_iter()
                .map(|attachment| (attachment.file_name, attachment.id))
                .collect();
        let diagram = &attachment_ids["diagram.png"];
        let report = &attachment_ids["my report.pdf"];

        let notes = documents::list(&database, id, LibraryView::Active).await?;
        let note = |title: &str| notes.iter().find(|note| note.title == title).cloned();
        let index = note("Index").ok_or("Index was not imported")?;
        let plan = note("Plan").ok_or("Plan was not imported")?;
        assert_eq!((index.folder_id, &plan.folder_id), (None, &projects));
        assert_eq!(
            documents::get(&database, id, &index.id).await?.markdown,
            format!(
                "[[Projects/Plan]] ![diagram.png](notium:attachment/{diagram}) \
                 ![Report](notium:attachment/{report}#page=2) \
                 [web](https://example.com/a.png) [Missing](missing.png)\n"
            )
        );
        assert_eq!(
            documents::get(&database, id, &plan.id).await?.markdown,
            format!("![Diagram](notium:attachment/{diagram})\n")
        );

        let canvas_list = canvases::list(&database, id, LibraryView::Active).await?;
        let canvas = |title: &str| {
            canvas_list
                .iter()
                .find(|canvas| canvas.title == title)
                .cloned()
        };
        let sub = canvas("Sub").ok_or("Sub was not imported")?;
        assert_eq!(sub.folder_id, projects);
        let board = canvas("Board").ok_or("Board was not imported")?;
        let board = canvases::get(&database, id, &board.id).await?;
        let contents: Vec<NodeContent> = board
            .content
            .nodes
            .into_iter()
            .map(|node| node.content)
            .collect();
        assert_eq!(
            contents,
            [
                NodeContent::Note {
                    note_id: plan.id.clone(),
                    subpath: Some("#Goals".into()),
                },
                NodeContent::Attachment {
                    attachment_id: report.clone(),
                },
                NodeContent::Text {
                    text: "Board.canvas".into(),
                },
                NodeContent::Canvas {
                    canvas_id: sub.id.clone(),
                },
                NodeContent::Text {
                    text: "Missing.md".into(),
                },
                NodeContent::Group {
                    label: None,
                    background: Some(diagram.clone()),
                    background_style: Some(canvases::BackgroundStyle::Repeat),
                },
            ]
        );
        assert_eq!(
            board.unavailable_node_ids,
            Vec::<String>::new(),
            "every imported reference is available"
        );
        assert!(
            attachments::open(&database, &store, id, diagram)
                .await
                .is_ok()
        );
        Ok(())
    })
}

#[test]
fn rejects_folder_imports_without_importing_anything() -> Result<(), Box<dyn Error>> {
    run(async |database, store, root| {
        let workspace = workspaces::create(&database, "Vault").await?;
        let id = workspace.id.as_str();

        let invalid_canvas = root.join("invalid-canvas");
        write(&invalid_canvas, "Notes/Plan.md", "Plan\n")?;
        write(&invalid_canvas, "image.png", b"png")?;
        write(
            &invalid_canvas,
            "Notes/Broken.canvas",
            r#"{"edges":[{"id":"e","fromNode":"a","toNode":"b"}]}"#,
        )?;
        assert!(matches!(
            import_folder(&database, &store, id, None, &invalid_canvas).await,
            Err(ImportError::InvalidCanvas { path, .. }) if path == "Notes/Broken.canvas"
        ));

        let invalid_note = root.join("invalid-note");
        write(&invalid_note, "image.png", b"png")?;
        write(&invalid_note, "Bad.md", [0xff, 0xfe, 0x00])?;
        assert!(matches!(
            import_folder(&database, &store, id, None, &invalid_note).await,
            Err(ImportError::InvalidNote(path)) if path == "Bad.md"
        ));

        let valid = root.join("valid");
        write(&valid, "Plan.md", "Plan\n")?;
        write(&valid, "image.png", b"png")?;
        assert!(matches!(
            import_folder(&database, &store, id, Some("missing"), &valid).await,
            Err(ImportError::LocationUnavailable)
        ));
        assert!(matches!(
            import_folder(&database, &store, id, None, &root.join("missing")).await,
            Err(ImportError::SourceUnavailable(_))
        ));
        assert!(matches!(
            import_folder(&database, &store, id, None, &valid.join("Plan.md")).await,
            Err(ImportError::SourceUnavailable(_))
        ));

        assert!(
            folders::list(&database, id, LibraryView::Active)
                .await?
                .is_empty()
        );
        assert!(
            documents::list(&database, id, LibraryView::Active)
                .await?
                .is_empty()
        );
        assert!(
            canvases::list(&database, id, LibraryView::Active)
                .await?
                .is_empty()
        );
        assert!(
            attachments::list(&database, id, LibraryView::Active)
                .await?
                .is_empty()
        );
        assert!(stored_files(&root.join("app-data"))?.is_empty());
        Ok(())
    })
}
