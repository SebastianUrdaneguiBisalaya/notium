//! Workspace operations that account for link visibility.

pub mod folders;

use notium_links as links;
pub use notium_workspaces::{LibraryView, Workspace, WorkspaceError, create, list, rename};

use notium_attachments::AttachmentStore;

use crate::{Database, write};

type Result<T> = std::result::Result<T, WorkspaceError>;

/// Moves a workspace to the trash and clears its active links.
///
/// # Errors
///
/// Returns an error if the workspace is missing or storage fails.
pub async fn delete(database: &Database, workspace_id: &str) -> Result<()> {
    write(database, async |transaction| {
        notium_workspaces::delete(transaction, workspace_id).await?;
        links::rebuild(transaction, workspace_id).await?;
        Ok(())
    })
    .await
}

/// Restores a workspace and indexes the notes that become active again.
///
/// # Errors
///
/// Returns an error if the workspace is missing or storage fails.
pub async fn restore(database: &Database, workspace_id: &str) -> Result<()> {
    write(database, async |transaction| {
        notium_workspaces::restore(transaction, workspace_id).await?;
        links::rebuild(transaction, workspace_id).await?;
        Ok(())
    })
    .await
}

/// Permanently deletes a workspace in the trash with all of its folders,
/// notes, canvases, and attachments, then removes the attachment files.
///
/// # Errors
///
/// Returns an error if the workspace is missing or not in the trash, or
/// storage fails.
pub async fn purge(database: &Database, store: &AttachmentStore, workspace_id: &str) -> Result<()> {
    let attachments = write(database, async |transaction| {
        notium_workspaces::require_trashed(transaction, workspace_id).await?;
        let documents = notium_documents::ids(transaction, workspace_id, None).await?;
        links::clear(transaction, workspace_id).await?;
        notium_documents::purge(transaction, workspace_id, &documents).await?;
        let canvases = notium_canvases::ids(transaction, workspace_id, None).await?;
        notium_canvases::purge(transaction, workspace_id, &canvases).await?;
        let attachments = notium_attachments::purge_workspace(transaction, workspace_id).await?;
        notium_workspaces::purge(transaction, workspace_id).await?;
        Ok::<_, WorkspaceError>(attachments)
    })
    .await?;
    notium_attachments::remove_files(store, &attachments);
    Ok(())
}
