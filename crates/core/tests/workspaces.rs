use std::error::Error;

use notium_core::{
    initialize,
    workspaces::{self, LibraryView, WorkspaceError, folders},
};

#[test]
fn nested_moves_preserve_the_tree_and_reject_invalid_parents() -> Result<(), Box<dyn Error>> {
    let directory = tempfile::tempdir()?;
    tokio::runtime::Builder::new_current_thread()
        .build()?
        .block_on(async {
            let database = initialize(directory.path()).await?;
            assert!(matches!(
                workspaces::create(&database, "  ").await,
                Err(WorkspaceError::InvalidName)
            ));
            let workspace = workspaces::create(&database, " Notes ").await?;
            assert_eq!(workspace.name, "Notes");
            workspaces::rename(&database, &workspace.id, "Research").await?;
            assert_eq!(
                workspaces::list(&database, LibraryView::Active).await?[0].name,
                "Research"
            );

            let root = folders::create(&database, &workspace.id, None, "Root").await?;
            let child = folders::create(&database, &workspace.id, Some(&root.id), "Child").await?;
            let grandchild =
                folders::create(&database, &workspace.id, Some(&child.id), "Grandchild").await?;
            let other = workspaces::create(&database, "Other").await?;
            let foreign = folders::create(&database, &other.id, None, "Foreign").await?;

            for parent in [&root.id, &grandchild.id] {
                assert!(matches!(
                    folders::move_to(&database, &workspace.id, &root.id, Some(parent)).await,
                    Err(WorkspaceError::FolderCycle)
                ));
            }
            assert!(matches!(
                folders::create(
                    &database,
                    &workspace.id,
                    Some(&foreign.id),
                    "Cross-workspace"
                )
                .await,
                Err(WorkspaceError::ParentUnavailable)
            ));
            assert!(matches!(
                folders::move_to(&database, &workspace.id, &child.id, Some(&foreign.id)).await,
                Err(WorkspaceError::ParentUnavailable)
            ));
            assert!(matches!(
                folders::rename(&database, &other.id, &child.id, "Wrong workspace").await,
                Err(WorkspaceError::FolderNotFound)
            ));

            folders::move_to(&database, &workspace.id, &child.id, None).await?;
            folders::rename(&database, &workspace.id, &child.id, "Moved").await?;
            let active = folders::list(&database, &workspace.id, LibraryView::Active).await?;
            assert_eq!(active.len(), 3);
            assert!(active.iter().any(|folder| {
                folder.id == child.id && folder.parent_id.is_none() && folder.name == "Moved"
            }));
            assert!(active.iter().any(|folder| {
                folder.id == grandchild.id && folder.parent_id.as_deref() == Some(child.id.as_str())
            }));
            Ok(())
        })
}

#[test]
fn restoring_ancestors_preserves_independent_deletions_after_reopening()
-> Result<(), Box<dyn Error>> {
    let directory = tempfile::tempdir()?;
    tokio::runtime::Builder::new_current_thread()
        .build()?
        .block_on(async {
            let database = initialize(directory.path()).await?;
            let workspace = workspaces::create(&database, "Research").await?;
            let root = folders::create(&database, &workspace.id, None, "Root").await?;
            let child = folders::create(&database, &workspace.id, Some(&root.id), "Child").await?;
            let sibling =
                folders::create(&database, &workspace.id, Some(&root.id), "Sibling").await?;
            let grandchild =
                folders::create(&database, &workspace.id, Some(&child.id), "Grandchild").await?;

            folders::delete(&database, &workspace.id, &child.id).await?;
            let trash = folders::list(&database, &workspace.id, LibraryView::Trash).await?;
            assert_eq!(trash.len(), 1);
            assert_eq!(trash[0].id, child.id);
            assert!(trash[0].deleted_at.is_some());

            folders::delete(&database, &workspace.id, &root.id).await?;
            workspaces::delete(&database, &workspace.id).await?;
            drop(database);

            let database = initialize(directory.path()).await?;
            assert!(
                workspaces::list(&database, LibraryView::Active)
                    .await?
                    .is_empty()
            );
            let workspace_trash = workspaces::list(&database, LibraryView::Trash).await?;
            assert_eq!(workspace_trash[0].id, workspace.id);
            assert!(workspace_trash[0].deleted_at.is_some());
            assert!(matches!(
                folders::restore(&database, &workspace.id, &root.id).await,
                Err(WorkspaceError::WorkspaceNotFound)
            ));

            workspaces::restore(&database, &workspace.id).await?;
            assert!(
                folders::list(&database, &workspace.id, LibraryView::Active)
                    .await?
                    .is_empty()
            );
            assert!(matches!(
                folders::restore(&database, &workspace.id, &child.id).await,
                Err(WorkspaceError::ParentUnavailable)
            ));

            folders::restore(&database, &workspace.id, &root.id).await?;
            let active = folders::list(&database, &workspace.id, LibraryView::Active).await?;
            assert_eq!(
                active.iter().map(|folder| &folder.id).collect::<Vec<_>>(),
                [&root.id, &sibling.id]
            );
            let trash = folders::list(&database, &workspace.id, LibraryView::Trash).await?;
            assert_eq!(trash.len(), 1);
            assert_eq!(trash[0].id, child.id);

            folders::restore(&database, &workspace.id, &child.id).await?;
            let active = folders::list(&database, &workspace.id, LibraryView::Active).await?;
            assert_eq!(active.len(), 4);
            assert!(active.iter().any(|folder| folder.id == grandchild.id));
            assert!(
                folders::list(&database, &workspace.id, LibraryView::Trash)
                    .await?
                    .is_empty()
            );
            Ok(())
        })
}
