use std::error::Error;

use notium_core::{
    documents, initialize,
    workspaces::{self, LibraryView, folders},
};
use notium_db::open_local;

/// Checks the `%Y-%m-%dT%H:%M:%fZ` shape, such as `2026-12-17T15:04:05.123Z`.
fn is_utc_iso(value: &str) -> bool {
    let bytes = value.as_bytes();
    bytes.len() == 24
        && bytes[10] == b'T'
        && bytes[19] == b'.'
        && bytes[23] == b'Z'
        && bytes.iter().enumerate().all(|(index, byte)| {
            matches!(index, 4 | 7 | 10 | 13 | 16 | 19 | 23) || byte.is_ascii_digit()
        })
}

#[test]
fn creation_and_deletion_times_are_iso_8601_utc() -> Result<(), Box<dyn Error>> {
    let directory = tempfile::tempdir()?;
    tokio::runtime::Builder::new_current_thread()
        .build()?
        .block_on(async {
            let database = initialize(directory.path()).await?;
            let workspace = workspaces::create(&database, "Research").await?;
            assert!(is_utc_iso(&workspace.created_at));
            let folder = folders::create(&database, &workspace.id, None, "Inbox").await?;
            assert!(is_utc_iso(&folder.created_at));
            let note =
                documents::create(&database, &workspace.id, Some(&folder.id), "Draft", "").await?;
            assert!(is_utc_iso(&note.summary.created_at));
            assert_eq!(note.summary.created_at, note.summary.saved_at);

            let saved = documents::save(
                &database,
                &workspace.id,
                &note.summary.id,
                1,
                "Draft",
                "Text",
            )
            .await?;
            assert_eq!(saved.summary.revision, 2);
            assert_eq!(saved.summary.created_at, note.summary.created_at);

            let listed = folders::list(&database, &workspace.id, LibraryView::Active).await?;
            assert_eq!(listed[0].created_at, folder.created_at);

            documents::delete(&database, &workspace.id, &note.summary.id).await?;
            folders::delete(&database, &workspace.id, &folder.id).await?;
            workspaces::delete(&database, &workspace.id).await?;

            let trashed_notes =
                documents::list(&database, &workspace.id, LibraryView::Trash).await?;
            let trashed_folders =
                folders::list(&database, &workspace.id, LibraryView::Trash).await?;
            let trashed_workspaces = workspaces::list(&database, LibraryView::Trash).await?;
            for deleted_at in [
                &trashed_notes[0].deleted_at,
                &trashed_folders[0].deleted_at,
                &trashed_workspaces[0].deleted_at,
            ] {
                assert!(
                    deleted_at.as_deref().is_some_and(is_utc_iso),
                    "{deleted_at:?}"
                );
            }
            assert_eq!(trashed_notes[0].created_at, note.summary.created_at);
            assert_eq!(trashed_folders[0].created_at, folder.created_at);
            assert_eq!(trashed_workspaces[0].created_at, workspace.created_at);
            Ok(())
        })
}

#[test]
fn upgrading_normalizes_deletion_times_and_backfills_creation_times() -> Result<(), Box<dyn Error>>
{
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
            ] {
                connection.execute_batch(sql).await?;
            }
            connection
                .execute_batch(
                    "INSERT INTO schema_migrations (version) VALUES (1), (2), (3), (4), (5);
                     INSERT INTO workspaces (id, name, deleted_at)
                        VALUES ('w', 'Workspace', '2026-03-04 05:06:07'),
                               ('active', 'Active', NULL);
                     INSERT INTO folders (id, workspace_id, name, deleted_at)
                        VALUES ('f', 'w', 'Folder', '2026-03-04 05:06:08');",
                )
                .await?;
            drop(connection);
            drop(database);

            let database = initialize(directory.path()).await?;
            let trashed = workspaces::list(&database, LibraryView::Trash).await?;
            assert_eq!(
                trashed[0].deleted_at.as_deref(),
                Some("2026-03-04T05:06:07.000Z")
            );
            assert!(is_utc_iso(&trashed[0].created_at));
            let active = workspaces::list(&database, LibraryView::Active).await?;
            assert_eq!(active[0].deleted_at, None);
            assert!(is_utc_iso(&active[0].created_at));

            let folders = folders::list(&database, "w", LibraryView::Trash).await?;
            assert_eq!(
                folders[0].deleted_at.as_deref(),
                Some("2026-03-04T05:06:08.000Z")
            );
            assert!(is_utc_iso(&folders[0].created_at));
            Ok(())
        })
}
