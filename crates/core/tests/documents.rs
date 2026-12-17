use std::{error::Error, sync::Barrier, thread};

use notium_core::{
    documents::{self, DocumentError},
    initialize,
    workspaces::{self, LibraryView, folders},
};
use turso::params;

#[test]
fn saves_title_and_markdown_snapshots_and_skips_unchanged_saves() -> Result<(), Box<dyn Error>> {
    let directory = tempfile::tempdir()?;
    tokio::runtime::Builder::new_current_thread()
        .build()?
        .block_on(async {
            let database = initialize(directory.path()).await?;
            let workspace = workspaces::create(&database, "Research").await?;
            assert!(matches!(
                documents::create(&database, &workspace.id, None, " ", "").await,
                Err(DocumentError::InvalidTitle)
            ));
            let original = "# Café\n\n- [ ] Research  \n";
            let note = documents::create(&database, &workspace.id, None, "Draft", original).await?;
            let id = &note.summary.id;
            assert_eq!(note.summary.revision, 1);
            assert_eq!(note.markdown, original);

            let unchanged =
                documents::save(&database, &workspace.id, id, 1, "Draft", original).await?;
            assert_eq!(unchanged.summary.revision, 1);
            assert_eq!(unchanged.summary.saved_at, note.summary.saved_at);
            let renamed =
                documents::save(&database, &workspace.id, id, 1, "Renamed", original).await?;
            assert_eq!(renamed.summary.revision, 2);
            let edited = documents::save(&database, &workspace.id, id, 2, "Renamed", "").await?;
            assert_eq!(edited.summary.revision, 3);
            assert!(matches!(
                documents::save(&database, &workspace.id, id, 2, "Renamed", "").await,
                Err(DocumentError::RevisionConflict(3))
            ));

            let connection = database.connect()?;
            let mut rows = connection
                .query(
                    "SELECT revision, title, markdown FROM document_revisions
                     WHERE document_id = ?1 ORDER BY revision",
                    [id.as_str()],
                )
                .await?;
            let mut revisions = Vec::new();
            while let Some(row) = rows.next().await? {
                revisions.push((
                    row.get::<i32>(0)?,
                    row.get::<String>(1)?,
                    row.get::<String>(2)?,
                ));
            }
            assert_eq!(
                revisions,
                [
                    (1, "Draft".to_owned(), original.to_owned()),
                    (2, "Renamed".to_owned(), original.to_owned()),
                    (3, "Renamed".to_owned(), String::new()),
                ]
            );
            Ok(())
        })
}

#[test]
fn concurrent_writers_from_one_revision_cannot_both_save() -> Result<(), Box<dyn Error>> {
    let directory = tempfile::tempdir()?;
    let runtime = tokio::runtime::Builder::new_current_thread().build()?;
    let (database, workspace_id, document_id) = runtime.block_on(async {
        let database = initialize(directory.path()).await?;
        let workspace = workspaces::create(&database, "Research").await?;
        let document = documents::create(&database, &workspace.id, None, "Draft", "").await?;
        Ok::<_, Box<dyn Error>>((database, workspace.id, document.summary.id))
    })?;
    let ready = Barrier::new(2);
    let outcomes = thread::scope(|scope| {
        let database = &database;
        let workspace_id = &workspace_id;
        let document_id = &document_id;
        let ready = &ready;
        let writers = ["first", "second"].map(|markdown| {
            scope.spawn(move || {
                let runtime = tokio::runtime::Builder::new_current_thread()
                    .build()
                    .expect("create test runtime");
                ready.wait();
                runtime.block_on(documents::save(
                    database,
                    workspace_id,
                    document_id,
                    1,
                    "Draft",
                    markdown,
                ))
            })
        });
        writers.map(|writer| writer.join().expect("writer should finish"))
    });
    let (winner, conflict) = match outcomes {
        [Ok(winner), Err(conflict)] | [Err(conflict), Ok(winner)] => (winner, conflict),
        unexpected => panic!("expected one save and one conflict, got {unexpected:?}"),
    };
    assert!(matches!(conflict, DocumentError::RevisionConflict(2)));
    let current = runtime.block_on(documents::get(&database, &workspace_id, &document_id))?;
    assert_eq!(current.summary.revision, 2);
    assert_eq!(current.markdown, winner.markdown);
    Ok(())
}

#[test]
fn a_failed_revision_insert_leaves_the_previous_revision_current() -> Result<(), Box<dyn Error>> {
    let directory = tempfile::tempdir()?;
    tokio::runtime::Builder::new_current_thread()
        .build()?
        .block_on(async {
            let database = initialize(directory.path()).await?;
            let workspace = workspaces::create(&database, "Research").await?;
            let note =
                documents::create(&database, &workspace.id, None, "Draft", "original").await?;
            let id = &note.summary.id;
            let connection = database.connect()?;
            // Reserve the next key to make the snapshot insert fail after the pointer update.
            connection
                .execute(
                    "INSERT INTO document_revisions (document_id, revision, title, markdown)
                     VALUES (?1, 2, 'Fixture', 'reserved')",
                    params![id.as_str()],
                )
                .await?;
            assert!(matches!(
                documents::save(&database, &workspace.id, id, 1, "Edit", "changed").await,
                Err(DocumentError::Database(_))
            ));
            let current = documents::get(&database, &workspace.id, id).await?;
            assert_eq!(current.summary.revision, 1);
            assert_eq!(current.summary.title, "Draft");
            assert_eq!(current.markdown, "original");
            connection
                .execute(
                    "DELETE FROM document_revisions WHERE document_id = ?1 AND revision = 2",
                    [id.as_str()],
                )
                .await?;
            let saved = documents::save(&database, &workspace.id, id, 1, "Edit", "changed").await?;
            assert_eq!(saved.summary.revision, 2);
            Ok(())
        })
}

#[test]
fn moves_and_trash_preserve_content_and_respect_workspace_boundaries() -> Result<(), Box<dyn Error>>
{
    let directory = tempfile::tempdir()?;
    tokio::runtime::Builder::new_current_thread()
        .build()?
        .block_on(async {
            let database = initialize(directory.path()).await?;
            let workspace = workspaces::create(&database, "Research").await?;
            let other = workspaces::create(&database, "Other").await?;
            let root = folders::create(&database, &workspace.id, None, "Root").await?;
            let nested =
                folders::create(&database, &workspace.id, Some(&root.id), "Nested").await?;
            let foreign = folders::create(&database, &other.id, None, "Foreign").await?;
            let note = documents::create(&database, &workspace.id, None, "Draft", "body").await?;
            let id = &note.summary.id;

            assert!(matches!(
                documents::move_to(&database, &workspace.id, id, Some(&foreign.id)).await,
                Err(DocumentError::LocationUnavailable)
            ));
            assert!(matches!(
                documents::get(&database, &other.id, id).await,
                Err(DocumentError::DocumentNotFound)
            ));
            documents::move_to(&database, &workspace.id, id, Some(&nested.id)).await?;
            let active = documents::list(&database, &workspace.id, LibraryView::Active).await?;
            assert_eq!(active.len(), 1);
            assert_eq!(active[0].folder_id.as_deref(), Some(nested.id.as_str()));

            folders::delete(&database, &workspace.id, &root.id).await?;
            for view in [LibraryView::Active, LibraryView::Trash] {
                assert!(
                    documents::list(&database, &workspace.id, view)
                        .await?
                        .is_empty()
                );
            }
            folders::restore(&database, &workspace.id, &root.id).await?;
            documents::delete(&database, &workspace.id, id).await?;
            workspaces::delete(&database, &workspace.id).await?;
            drop(database);

            let database = initialize(directory.path()).await?;
            assert!(matches!(
                documents::restore(&database, &workspace.id, id).await,
                Err(DocumentError::LocationUnavailable)
            ));
            workspaces::restore(&database, &workspace.id).await?;
            assert!(
                documents::list(&database, &workspace.id, LibraryView::Active)
                    .await?
                    .is_empty()
            );
            let trash = documents::list(&database, &workspace.id, LibraryView::Trash).await?;
            assert_eq!(trash[0].id, *id);
            assert!(trash[0].deleted_at.is_some());
            documents::restore(&database, &workspace.id, id).await?;
            let restored = documents::get(&database, &workspace.id, id).await?;
            assert_eq!(restored.summary.revision, 1);
            assert_eq!(
                restored.summary.folder_id.as_deref(),
                Some(nested.id.as_str())
            );
            assert_eq!(restored.markdown, "body");
            Ok(())
        })
}
