//! Workspace and folder storage, including recoverable deletion.

pub mod folders;

use serde::{Deserialize, Serialize};
use specta::Type;
use turso::{Connection, params, transaction::Transaction};
use uuid::Uuid;

use notium_db::{Database, connect, exists};

/// Selects the active collection or its explicitly deleted items.
#[derive(Clone, Copy, Debug, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub enum LibraryView {
    /// Items visible in the library.
    Active,
    /// Items that were individually moved to the trash.
    Trash,
}

/// A workspace and its own deletion state.
#[derive(Debug, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct Workspace {
    /// Stable workspace identifier.
    pub id: String,
    /// User-facing workspace name.
    pub name: String,
    /// ISO 8601 UTC creation time.
    pub created_at: String,
    /// ISO 8601 UTC deletion time when the workspace is in the trash.
    pub deleted_at: Option<String>,
}

/// An error from a workspace or folder operation.
#[derive(Debug, thiserror::Error, Serialize, Type)]
#[serde(tag = "code", content = "detail", rename_all = "camelCase")]
pub enum WorkspaceError {
    /// The supplied name is empty after trimming.
    #[error("Name must not be empty")]
    InvalidName,
    /// The workspace is missing or unavailable for the requested operation.
    #[error("Workspace not found")]
    WorkspaceNotFound,
    /// The folder is missing or unavailable for the requested operation.
    #[error("Folder not found in the workspace")]
    FolderNotFound,
    /// The target parent is unavailable in this workspace.
    #[error("Parent folder is not active in the workspace")]
    ParentUnavailable,
    /// The move would place a folder under itself or one of its descendants.
    #[error("Cannot move a folder inside itself or one of its descendants")]
    FolderCycle,
    /// The item must be in the trash before it can be permanently deleted.
    #[error("Only items in the trash can be permanently deleted")]
    NotInTrash,
    /// Turso could not complete the operation.
    #[error("Database operation failed: {0}")]
    Database(String),
}

impl From<turso::Error> for WorkspaceError {
    fn from(error: turso::Error) -> Self {
        Self::Database(error.to_string())
    }
}

type Result<T> = std::result::Result<T, WorkspaceError>;

/// Creates an active workspace.
///
/// # Errors
///
/// Returns an error if the name is blank or storage fails.
pub async fn create(database: &Database, name: &str) -> Result<Workspace> {
    let name = validate_name(name)?;
    let id = Uuid::new_v4().to_string();
    let connection = connect(database).await?;
    let created_at = connection
        .query(
            "INSERT INTO workspaces (id, name, created_at)
             VALUES (?1, ?2, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
             RETURNING created_at",
            params![id.as_str(), name],
        )
        .await?
        .next()
        .await?
        .ok_or(WorkspaceError::WorkspaceNotFound)?
        .get(0)?;
    Ok(Workspace {
        id,
        name: name.to_owned(),
        created_at,
        deleted_at: None,
    })
}

/// Lists active or explicitly deleted workspaces.
///
/// # Errors
///
/// Returns an error if storage fails.
pub async fn list(database: &Database, view: LibraryView) -> Result<Vec<Workspace>> {
    let trashed = matches!(view, LibraryView::Trash);
    let connection = connect(database).await?;
    let mut rows = connection
        .query(
            "SELECT id, name, created_at, deleted_at FROM workspaces
             WHERE (deleted_at IS NOT NULL) = ?1
             ORDER BY name, id",
            [trashed],
        )
        .await?;
    let mut workspaces = Vec::new();
    while let Some(row) = rows.next().await? {
        workspaces.push(Workspace {
            id: row.get(0)?,
            name: row.get(1)?,
            created_at: row.get(2)?,
            deleted_at: row.get(3)?,
        });
    }
    Ok(workspaces)
}

/// Renames an active workspace.
///
/// # Errors
///
/// Returns an error if the name is blank, the workspace is inactive or missing,
/// or storage fails.
pub async fn rename(database: &Database, workspace_id: &str, name: &str) -> Result<()> {
    let name = validate_name(name)?;
    let changed = connect(database)
        .await?
        .execute(
            "UPDATE workspaces SET name = ?2 WHERE id = ?1 AND deleted_at IS NULL",
            params![workspace_id, name],
        )
        .await?;
    require_workspace_update(changed)
}

/// Moves a workspace to the trash without changing its descendants.
///
/// # Errors
///
/// Returns an error if the workspace is missing or storage fails.
pub async fn delete(transaction: &Transaction<'_>, workspace_id: &str) -> Result<()> {
    let changed = transaction
        .execute(
            "UPDATE workspaces SET deleted_at = COALESCE(deleted_at, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
             WHERE id = ?1",
            [workspace_id],
        )
        .await?;
    require_workspace_update(changed)?;
    Ok(())
}

/// Restores a workspace while preserving its descendants' deletion states.
///
/// # Errors
///
/// Returns an error if the workspace is missing or storage fails.
pub async fn restore(transaction: &Transaction<'_>, workspace_id: &str) -> Result<()> {
    let changed = transaction
        .execute(
            "UPDATE workspaces SET deleted_at = NULL WHERE id = ?1",
            [workspace_id],
        )
        .await?;
    require_workspace_update(changed)?;
    Ok(())
}

/// Checks that a workspace is in the trash.
///
/// # Errors
///
/// Returns an error if the workspace is missing or active, or storage fails.
pub async fn require_trashed(connection: &Connection, workspace_id: &str) -> Result<()> {
    let mut rows = connection
        .query(
            "SELECT deleted_at IS NOT NULL FROM workspaces WHERE id = ?1",
            [workspace_id],
        )
        .await?;
    let row = rows
        .next()
        .await?
        .ok_or(WorkspaceError::WorkspaceNotFound)?;
    if row.get::<i64>(0)? == 0 {
        return Err(WorkspaceError::NotInTrash);
    }
    Ok(())
}

/// Permanently deletes a workspace and its folders.
///
/// The caller must check that the workspace is in the trash and remove its
/// documents, links, and attachments first, in the same transaction.
///
/// # Errors
///
/// Returns an error if the workspace still has dependent rows or storage fails.
pub async fn purge(transaction: &Transaction<'_>, workspace_id: &str) -> turso::Result<()> {
    let folders = {
        let mut rows = transaction
            .query(
                "SELECT id FROM folders WHERE workspace_id = ?1 AND parent_id IS NULL",
                [workspace_id],
            )
            .await?;
        let mut roots = Vec::new();
        while let Some(row) = rows.next().await? {
            roots.push(row.get::<String>(0)?);
        }
        roots
    };
    for root in folders {
        let subtree = folders::subtree(transaction, workspace_id, &root).await?;
        folders::purge(transaction, workspace_id, &subtree).await?;
    }
    transaction
        .execute("DELETE FROM workspaces WHERE id = ?1", [workspace_id])
        .await?;
    Ok(())
}

fn require_workspace_update(changed: u64) -> Result<()> {
    if changed == 0 {
        return Err(WorkspaceError::WorkspaceNotFound);
    }
    Ok(())
}

fn validate_name(name: &str) -> Result<&str> {
    let name = name.trim();
    if name.is_empty() {
        return Err(WorkspaceError::InvalidName);
    }
    Ok(name)
}

/// Checks whether a workspace exists, including its trash state.
///
/// # Errors
///
/// Returns an error if storage fails.
pub async fn workspace_exists(connection: &Connection, workspace_id: &str) -> turso::Result<bool> {
    exists(
        connection,
        "SELECT EXISTS(SELECT 1 FROM workspaces WHERE id = ?1)",
        [workspace_id],
    )
    .await
}

/// Checks whether a workspace root or folder accepts active documents.
///
/// # Errors
///
/// Returns an error if storage fails.
pub async fn location_is_active(
    connection: &Connection,
    workspace_id: &str,
    folder_id: Option<&str>,
) -> turso::Result<bool> {
    match folder_id {
        Some(folder_id) => {
            exists(
                connection,
                "SELECT EXISTS(SELECT 1 FROM active_folders WHERE workspace_id = ?1 AND id = ?2)",
                params![workspace_id, folder_id],
            )
            .await
        }
        None => {
            exists(
                connection,
                "SELECT EXISTS(SELECT 1 FROM workspaces WHERE id = ?1 AND deleted_at IS NULL)",
                [workspace_id],
            )
            .await
        }
    }
}
