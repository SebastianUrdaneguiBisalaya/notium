//! Workspace operations that account for link visibility.

pub mod folders;

use notium_links as links;
pub use notium_workspaces::{LibraryView, Workspace, WorkspaceError, create, list, rename};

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
