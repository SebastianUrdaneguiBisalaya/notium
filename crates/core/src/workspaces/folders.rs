//! Folder operations that update references and graph visibility.

use notium_links as links;
pub use notium_workspaces::folders::{Folder, create, list};

use crate::{Database, write};

use super::{Result, WorkspaceError};

/// Renames an active folder and preserves affected note references.
///
/// # Errors
///
/// Returns an error if the name is blank, the folder is unavailable,
/// or storage fails.
pub async fn rename(
    database: &Database,
    workspace_id: &str,
    folder_id: &str,
    name: &str,
) -> Result<()> {
    write(database, async |transaction| {
        let before = links::Snapshot::load(transaction, workspace_id).await?;
        notium_workspaces::folders::rename(transaction, workspace_id, folder_id, name).await?;
        links::reconcile_locations(transaction, workspace_id, &before)
            .await
            .map_err(|error| WorkspaceError::Database(error.to_string()))
    })
    .await
}

/// Moves an active folder and preserves affected note references.
///
/// # Errors
///
/// Returns an error if the folder or destination is unavailable, the move
/// would create a cycle, or storage fails.
pub async fn move_to(
    database: &Database,
    workspace_id: &str,
    folder_id: &str,
    parent_id: Option<&str>,
) -> Result<()> {
    write(database, async |transaction| {
        let before = links::Snapshot::load(transaction, workspace_id).await?;
        notium_workspaces::folders::move_to(transaction, workspace_id, folder_id, parent_id)
            .await?;
        links::reconcile_locations(transaction, workspace_id, &before)
            .await
            .map_err(|error| WorkspaceError::Database(error.to_string()))
    })
    .await
}

/// Moves a folder to the trash and updates the active link index.
///
/// # Errors
///
/// Returns an error if the folder is unavailable or storage fails.
pub async fn delete(database: &Database, workspace_id: &str, folder_id: &str) -> Result<()> {
    write(database, async |transaction| {
        notium_workspaces::folders::delete(transaction, workspace_id, folder_id).await?;
        links::rebuild(transaction, workspace_id).await?;
        Ok(())
    })
    .await
}

/// Restores a folder and indexes the notes that become active again.
///
/// # Errors
///
/// Returns an error if the folder or its location is unavailable or storage fails.
pub async fn restore(database: &Database, workspace_id: &str, folder_id: &str) -> Result<()> {
    write(database, async |transaction| {
        notium_workspaces::folders::restore(transaction, workspace_id, folder_id).await?;
        links::rebuild(transaction, workspace_id).await?;
        Ok(())
    })
    .await
}

/// Permanently deletes a folder in the trash with its subfolders and their
/// notes and canvases.
///
/// # Errors
///
/// Returns an error if the folder is missing or not itself in the trash, or
/// storage fails.
pub async fn purge(database: &Database, workspace_id: &str, folder_id: &str) -> Result<()> {
    write(database, async |transaction| {
        let folders =
            notium_workspaces::folders::trashed_subtree(transaction, workspace_id, folder_id)
                .await?;
        let mut documents = Vec::new();
        let mut canvases = Vec::new();
        for folder in &folders {
            documents.extend(notium_documents::ids(transaction, workspace_id, Some(folder)).await?);
            canvases.extend(notium_canvases::ids(transaction, workspace_id, Some(folder)).await?);
        }
        links::clear(transaction, workspace_id).await?;
        notium_documents::purge(transaction, workspace_id, &documents).await?;
        notium_canvases::purge(transaction, workspace_id, &canvases).await?;
        notium_workspaces::folders::purge(transaction, workspace_id, &folders).await?;
        links::rebuild(transaction, workspace_id).await?;
        Ok(())
    })
    .await
}
