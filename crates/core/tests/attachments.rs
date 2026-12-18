use std::{error::Error, fs, path::Path};

use notium_core::{
    attachments::{self, AttachmentError, AttachmentStore},
    documents::{self, DocumentError, import::import_markdown},
    initialize,
    workspaces::{self, LibraryView, folders},
};

fn stored_files(app_data: &Path) -> Result<Vec<String>, Box<dyn Error>> {
    let mut names = Vec::new();
    for directory in [
        app_data.join("attachments"),
        app_data.join("attachments/.staging"),
    ] {
        for entry in fs::read_dir(directory)? {
            let entry = entry?;
            if entry.file_type()?.is_file() {
                names.push(entry.file_name().to_string_lossy().into_owned());
            }
        }
    }
    names.sort();
    Ok(names)
}

#[test]
fn attaches_markdown_as_a_file_and_imports_it_as_a_note() -> Result<(), Box<dyn Error>> {
    let directory = tempfile::tempdir()?;
    let app_data = directory.path().join("app-data");
    let source = directory.path().join("Meeting notes.md");
    let markdown = "# Meeting\n\n- [ ] Follow up\n";
    fs::write(&source, format!("\u{feff}{markdown}"))?;
    tokio::runtime::Builder::new_current_thread()
        .build()?
        .block_on(async {
            let database = initialize(&app_data).await?;
            let store = AttachmentStore::new(&app_data)?;
            let workspace = workspaces::create(&database, "Research").await?;
            let folder = folders::create(&database, &workspace.id, None, "Inbox").await?;

            let attachment = attachments::attach(&database, &store, &workspace.id, &source).await?;
            assert_eq!(attachment.file_name, "Meeting notes.md");
            assert_eq!(attachment.size_bytes, fs::metadata(&source)?.len());
            let file = attachments::open(&database, &store, &workspace.id, &attachment.id).await?;
            assert_eq!(fs::read(&file.path)?, fs::read(&source)?);
            assert_eq!(stored_files(&app_data)?, [attachment.id.clone()]);

            let note = import_markdown(&database, &workspace.id, Some(&folder.id), &source).await?;
            assert_eq!(note.summary.title, "Meeting notes");
            assert_eq!(note.summary.folder_id.as_deref(), Some(folder.id.as_str()));
            assert_eq!(note.summary.revision, 1);
            assert_eq!(note.markdown, markdown);
            let edited = documents::save(
                &database,
                &workspace.id,
                &note.summary.id,
                1,
                "Meeting notes",
                "Edited",
            )
            .await?;
            assert_eq!(edited.summary.revision, 2);

            let text = directory.path().join("notes.txt");
            fs::write(&text, markdown)?;
            assert!(matches!(
                import_markdown(&database, &workspace.id, None, &text).await,
                Err(DocumentError::UnsupportedImport)
            ));
            let binary = directory.path().join("binary.md");
            fs::write(&binary, [0xff, 0xfe, 0x00])?;
            assert!(matches!(
                import_markdown(&database, &workspace.id, None, &binary).await,
                Err(DocumentError::UnsupportedImport)
            ));
            assert!(matches!(
                import_markdown(
                    &database,
                    &workspace.id,
                    None,
                    &directory.path().join("missing.md")
                )
                .await,
                Err(DocumentError::SourceUnavailable(_))
            ));
            folders::delete(&database, &workspace.id, &folder.id).await?;
            assert!(matches!(
                import_markdown(&database, &workspace.id, Some(&folder.id), &source).await,
                Err(DocumentError::LocationUnavailable)
            ));
            Ok(())
        })
}

#[test]
fn deleted_attachments_stay_available_to_referencing_revisions() -> Result<(), Box<dyn Error>> {
    let directory = tempfile::tempdir()?;
    let app_data = directory.path().join("app-data");
    let source = directory.path().join("diagram.png");
    fs::write(&source, [0x89, b'P', b'N', b'G'])?;
    tokio::runtime::Builder::new_current_thread()
        .build()?
        .block_on(async {
            let database = initialize(&app_data).await?;
            let store = AttachmentStore::new(&app_data)?;
            let workspace = workspaces::create(&database, "Research").await?;
            let referenced = attachments::attach(&database, &store, &workspace.id, &source).await?;
            let unreferenced =
                attachments::attach(&database, &store, &workspace.id, &source).await?;
            let note = documents::create(
                &database,
                &workspace.id,
                None,
                "Diagram",
                &format!("![Diagram]({})", attachments::reference(&referenced.id)),
            )
            .await?;
            documents::save(&database, &workspace.id, &note.summary.id, 1, "Diagram", "").await?;

            for attachment in [&referenced, &unreferenced] {
                attachments::delete(&database, &workspace.id, &attachment.id).await?;
            }
            assert!(
                attachments::list(&database, &workspace.id, LibraryView::Active)
                    .await?
                    .is_empty()
            );
            let trash = attachments::list(&database, &workspace.id, LibraryView::Trash).await?;
            assert_eq!(trash.len(), 2);
            assert!(
                trash
                    .iter()
                    .all(|attachment| attachment.deleted_at.is_some())
            );

            let file = attachments::open(&database, &store, &workspace.id, &referenced.id).await?;
            assert_eq!(fs::read(file.path)?, fs::read(&source)?);
            assert!(matches!(
                attachments::open(&database, &store, &workspace.id, &unreferenced.id).await,
                Err(AttachmentError::AttachmentNotFound)
            ));

            attachments::restore(&database, &workspace.id, &unreferenced.id).await?;
            attachments::open(&database, &store, &workspace.id, &unreferenced.id).await?;
            let active = attachments::list(&database, &workspace.id, LibraryView::Active).await?;
            assert_eq!(active.len(), 1);
            assert_eq!(active[0].id, unreferenced.id);

            let other = workspaces::create(&database, "Other").await?;
            assert!(matches!(
                attachments::open(&database, &store, &other.id, &unreferenced.id).await,
                Err(AttachmentError::AttachmentNotFound)
            ));
            assert!(matches!(
                attachments::delete(&database, &other.id, &unreferenced.id).await,
                Err(AttachmentError::AttachmentNotFound)
            ));
            Ok(())
        })
}

#[test]
fn failed_attachments_and_interrupted_copies_leave_no_files() -> Result<(), Box<dyn Error>> {
    let directory = tempfile::tempdir()?;
    let app_data = directory.path().join("app-data");
    let source = directory.path().join("report.pdf");
    fs::write(&source, b"%PDF-1.7")?;
    tokio::runtime::Builder::new_current_thread()
        .build()?
        .block_on(async {
            let database = initialize(&app_data).await?;
            let store = AttachmentStore::new(&app_data)?;
            let workspace = workspaces::create(&database, "Research").await?;

            assert!(matches!(
                attachments::attach(&database, &store, "missing", &source).await,
                Err(AttachmentError::WorkspaceNotFound)
            ));
            assert!(matches!(
                attachments::attach(&database, &store, &workspace.id, directory.path()).await,
                Err(AttachmentError::SourceUnavailable(_))
            ));
            assert!(stored_files(&app_data)?.is_empty());

            let kept = attachments::attach(&database, &store, &workspace.id, &source).await?;
            attachments::delete(&database, &workspace.id, &kept.id).await?;
            fs::write(app_data.join("attachments/.staging/.tmpcopy"), b"partial")?;
            fs::write(app_data.join("attachments/orphan"), b"no metadata")?;
            attachments::recover(&database, &store).await?;
            assert_eq!(stored_files(&app_data)?, [kept.id.clone()]);
            Ok(())
        })
}

#[test]
fn attaches_content_without_a_source_file_under_its_file_name() -> Result<(), Box<dyn Error>> {
    let directory = tempfile::tempdir()?;
    let app_data = directory.path().join("app-data");
    tokio::runtime::Builder::new_current_thread()
        .build()?
        .block_on(async {
            let database = initialize(&app_data).await?;
            let store = AttachmentStore::new(&app_data)?;
            let workspace = workspaces::create(&database, "Research").await?;

            let content = std::io::Cursor::new(vec![1_u8, 2, 3]);
            let attachment = attachments::attach_reader(
                &database,
                &store,
                &workspace.id,
                "../pasted.png",
                content,
            )
            .await?;
            assert_eq!(attachment.file_name, "pasted.png");
            assert_eq!(attachment.size_bytes, 3);
            let file = attachments::open(&database, &store, &workspace.id, &attachment.id).await?;
            assert_eq!(fs::read(file.path)?, [1, 2, 3]);

            let unnamed = attachments::attach_reader(
                &database,
                &store,
                &workspace.id,
                "..",
                std::io::Cursor::new(Vec::new()),
            )
            .await;
            assert!(matches!(
                unnamed,
                Err(AttachmentError::SourceUnavailable(_))
            ));
            Ok(())
        })
}
