use std::{error::Error, fs};

use notium_core::{
    Database,
    attachments::{self, AttachmentError, AttachmentStore},
    documents::{self, DocumentError},
    initialize,
    links::{self, LinkStatus},
    maintenance,
    workspaces::{self, LibraryView, WorkspaceError, folders},
};
use turso::params;

async fn count(database: &Database, sql: &str, id: &str) -> Result<i64, Box<dyn Error>> {
    let connection = database.connect()?;
    let row = connection.prepare(sql).await?.query_row([id]).await?;
    Ok(row.get::<i64>(0)?)
}

/// Size of the database file and its write-ahead log.
fn database_size(app_data: &std::path::Path) -> u64 {
    ["notium.db", "notium.db-wal"]
        .iter()
        .filter_map(|name| fs::metadata(app_data.join(name)).ok())
        .map(|metadata| metadata.len())
        .sum()
}

#[test]
fn permanently_deletes_trashed_notes_and_leaves_links_unresolved() -> Result<(), Box<dyn Error>> {
    let directory = tempfile::tempdir()?;
    tokio::runtime::Builder::new_current_thread()
        .build()?
        .block_on(async {
            let database = initialize(directory.path()).await?;
            let workspace = workspaces::create(&database, "Research").await?;
            let id = workspace.id.as_str();
            let source = documents::create(&database, id, None, "Source", "See [[Target]]").await?;
            let target = documents::create(&database, id, None, "Target", "v1").await?;
            documents::save(&database, id, &target.summary.id, 1, "Target", "v2").await?;

            assert!(matches!(
                documents::purge(&database, id, &target.summary.id).await,
                Err(DocumentError::NotInTrash)
            ));
            documents::delete(&database, id, &target.summary.id).await?;
            documents::purge(&database, id, &target.summary.id).await?;

            assert_eq!(
                count(
                    &database,
                    "SELECT COUNT(*) FROM document_revisions WHERE document_id = ?1",
                    &target.summary.id
                )
                .await?,
                0
            );
            assert!(
                documents::list(&database, id, LibraryView::Trash)
                    .await?
                    .is_empty()
            );
            let outgoing = links::document_links(&database, id, &source.summary.id)
                .await?
                .outgoing;
            assert_eq!(outgoing.len(), 1);
            assert_eq!(outgoing[0].status, LinkStatus::Unresolved);
            assert_eq!(
                documents::get(&database, id, &source.summary.id)
                    .await?
                    .markdown,
                "See [[Target]]"
            );
            assert!(matches!(
                documents::purge(&database, id, &target.summary.id).await,
                Err(DocumentError::DocumentNotFound)
            ));
            Ok(())
        })
}

#[test]
fn permanently_deletes_trashed_folders_with_their_contents() -> Result<(), Box<dyn Error>> {
    let directory = tempfile::tempdir()?;
    tokio::runtime::Builder::new_current_thread()
        .build()?
        .block_on(async {
            let database = initialize(directory.path()).await?;
            let workspace = workspaces::create(&database, "Research").await?;
            let id = workspace.id.as_str();
            let parent = folders::create(&database, id, None, "Parent").await?;
            let child = folders::create(&database, id, Some(&parent.id), "Child").await?;
            let sibling = folders::create(&database, id, None, "Sibling").await?;
            let nested = documents::create(&database, id, Some(&child.id), "Nested", "").await?;
            let kept = documents::create(&database, id, Some(&sibling.id), "Kept", "").await?;
            let root =
                documents::create(&database, id, None, "Root", "[[/Parent/Child/Nested]]").await?;

            assert!(matches!(
                folders::purge(&database, id, &parent.id).await,
                Err(WorkspaceError::NotInTrash)
            ));
            folders::delete(&database, id, &parent.id).await?;
            assert!(matches!(
                folders::purge(&database, id, &child.id).await,
                Err(WorkspaceError::NotInTrash)
            ));
            folders::purge(&database, id, &parent.id).await?;

            for folder in [&parent.id, &child.id] {
                assert_eq!(
                    count(
                        &database,
                        "SELECT COUNT(*) FROM folders WHERE id = ?1",
                        folder
                    )
                    .await?,
                    0
                );
            }
            assert_eq!(
                count(
                    &database,
                    "SELECT COUNT(*) FROM documents WHERE id = ?1",
                    &nested.summary.id
                )
                .await?,
                0
            );
            documents::get(&database, id, &kept.summary.id).await?;
            let active = folders::list(&database, id, LibraryView::Active).await?;
            assert_eq!(active.len(), 1);
            assert_eq!(active[0].id, sibling.id);
            let outgoing = links::document_links(&database, id, &root.summary.id)
                .await?
                .outgoing;
            assert_eq!(outgoing[0].status, LinkStatus::Unresolved);
            Ok(())
        })
}

#[test]
fn permanently_deletes_unreferenced_trashed_attachments() -> Result<(), Box<dyn Error>> {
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
            let id = workspace.id.as_str();
            let attachment = attachments::attach(&database, &store, id, &source).await?;
            let file = store.file_path(&attachment.id);
            let note = documents::create(
                &database,
                id,
                None,
                "Diagram",
                &format!("![d]({})", attachments::reference(&attachment.id)),
            )
            .await?;
            documents::save(&database, id, &note.summary.id, 1, "Diagram", "").await?;

            assert!(matches!(
                attachments::purge(&database, &store, id, &attachment.id).await,
                Err(AttachmentError::NotInTrash)
            ));
            attachments::delete(&database, id, &attachment.id).await?;
            assert!(matches!(
                attachments::purge(&database, &store, id, &attachment.id).await,
                Err(AttachmentError::InUse)
            ));
            documents::delete(&database, id, &note.summary.id).await?;
            assert!(matches!(
                attachments::purge(&database, &store, id, &attachment.id).await,
                Err(AttachmentError::InUse)
            ));
            assert!(file.is_file());

            documents::purge(&database, id, &note.summary.id).await?;
            attachments::purge(&database, &store, id, &attachment.id).await?;
            assert!(!file.exists());
            assert!(
                attachments::list(&database, id, LibraryView::Trash)
                    .await?
                    .is_empty()
            );
            Ok(())
        })
}

#[test]
fn permanently_deletes_trashed_workspaces_and_compacts_the_database() -> Result<(), Box<dyn Error>>
{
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
            let other = workspaces::create(&database, "Other").await?;
            let id = workspace.id.as_str();
            let parent = folders::create(&database, id, None, "Parent").await?;
            folders::create(&database, id, Some(&parent.id), "Child").await?;
            let attachment = attachments::attach(&database, &store, id, &source).await?;
            let large = "x".repeat(1024 * 1024);
            let note = documents::create(
                &database,
                id,
                Some(&parent.id),
                "Large",
                &format!("{large} ![r]({})", attachments::reference(&attachment.id)),
            )
            .await?;
            documents::create(&database, id, None, "Link", "[[Large]]").await?;
            let kept = documents::create(&database, &other.id, None, "Kept", "").await?;

            assert!(matches!(
                workspaces::purge(&database, &store, id).await,
                Err(WorkspaceError::NotInTrash)
            ));
            workspaces::delete(&database, id).await?;
            let size_before = database_size(&app_data);
            workspaces::purge(&database, &store, id).await?;

            for (sql, value) in [
                ("SELECT COUNT(*) FROM workspaces WHERE id = ?1", id),
                ("SELECT COUNT(*) FROM folders WHERE workspace_id = ?1", id),
                ("SELECT COUNT(*) FROM documents WHERE workspace_id = ?1", id),
                (
                    "SELECT COUNT(*) FROM attachments WHERE workspace_id = ?1",
                    id,
                ),
                (
                    "SELECT COUNT(*) FROM document_links WHERE workspace_id = ?1",
                    id,
                ),
                (
                    "SELECT COUNT(*) FROM document_revisions WHERE document_id = ?1",
                    note.summary.id.as_str(),
                ),
            ] {
                assert_eq!(count(&database, sql, value).await?, 0, "{sql}");
            }
            assert!(!store.file_path(&attachment.id).exists());
            assert!(
                workspaces::list(&database, LibraryView::Trash)
                    .await?
                    .is_empty()
            );
            documents::get(&database, &other.id, &kept.summary.id).await?;
            assert!(matches!(
                workspaces::purge(&database, &store, id).await,
                Err(WorkspaceError::WorkspaceNotFound)
            ));

            maintenance::compact(&database).await?;
            let size_after = database_size(&app_data);
            assert!(
                size_after < size_before,
                "{size_after} should be below {size_before}"
            );
            let connection = database.connect()?;
            let row = connection
                .prepare("SELECT COUNT(*) FROM documents WHERE workspace_id = ?1")
                .await?
                .query_row(params![other.id.as_str()])
                .await?;
            assert_eq!(row.get::<i64>(0)?, 1);
            Ok(())
        })
}
