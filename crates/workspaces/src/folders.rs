//! Folder hierarchy and trash operations within a workspace.

use serde::Serialize;
use specta::Type;
use turso::{
    Connection, params,
    transaction::{Transaction, TransactionBehavior},
};
use uuid::Uuid;

use notium_db::{Database, connect, exists};

use super::{
    LibraryView, Result, WorkspaceError, location_is_active, validate_name, workspace_exists,
};

/// A folder and its location within a workspace.
#[derive(Debug, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct Folder {
    /// Stable folder identifier.
    pub id: String,
    /// Workspace that owns the folder.
    pub workspace_id: String,
    /// Parent folder identifier, or no parent for a root folder.
    pub parent_id: Option<String>,
    /// User-facing folder name.
    pub name: String,
    /// ISO 8601 UTC creation time.
    pub created_at: String,
    /// ISO 8601 UTC deletion time when this folder itself is in the trash.
    pub deleted_at: Option<String>,
}

/// Creates a folder at the workspace root or beneath an active parent.
///
/// # Errors
///
/// Returns an error if the name is blank, the workspace or parent is
/// unavailable, or storage fails.
pub async fn create(
    database: &Database,
    workspace_id: &str,
    parent_id: Option<&str>,
    name: &str,
) -> Result<Folder> {
    let mut connection = connect(database).await?;
    let transaction = connection
        .transaction_with_behavior(TransactionBehavior::Immediate)
        .await?;
    let folder = insert(&transaction, workspace_id, parent_id, name).await?;
    transaction.commit().await?;
    Ok(folder)
}

/// Creates a folder within the caller's transaction.
///
/// # Errors
///
/// Returns an error if the name is blank, the workspace or parent is
/// unavailable, or storage fails.
pub async fn insert(
    transaction: &Transaction<'_>,
    workspace_id: &str,
    parent_id: Option<&str>,
    name: &str,
) -> Result<Folder> {
    let name = validate_name(name)?;
    require_available_parent(transaction, workspace_id, parent_id).await?;

    let id = Uuid::new_v4().to_string();
    let created_at = transaction
        .query(
            "INSERT INTO folders (id, workspace_id, parent_id, name, created_at)
             VALUES (?1, ?2, ?3, ?4, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
             RETURNING created_at",
            params![id.as_str(), workspace_id, parent_id, name],
        )
        .await?
        .next()
        .await?
        .ok_or(WorkspaceError::FolderNotFound)?
        .get(0)?;
    Ok(Folder {
        id,
        workspace_id: workspace_id.to_owned(),
        parent_id: parent_id.map(str::to_owned),
        name: name.to_owned(),
        created_at,
        deleted_at: None,
    })
}

/// Lists the workspace's active folders or its explicitly deleted folders.
///
/// # Errors
///
/// Returns an error if the workspace is unknown or storage fails.
pub async fn list(
    database: &Database,
    workspace_id: &str,
    view: LibraryView,
) -> Result<Vec<Folder>> {
    let connection = connect(database).await?;
    if !workspace_exists(&connection, workspace_id).await? {
        return Err(WorkspaceError::WorkspaceNotFound);
    }

    let sql = match view {
        LibraryView::Active => {
            "SELECT f.id, f.workspace_id, f.parent_id, f.name, f.created_at, NULL
             FROM active_folders a JOIN folders f ON f.workspace_id = a.workspace_id AND f.id = a.id
             WHERE a.workspace_id = ?1 ORDER BY f.name, f.id"
        }
        LibraryView::Trash => {
            "SELECT id, workspace_id, parent_id, name, created_at, deleted_at FROM folders
             WHERE workspace_id = ?1 AND deleted_at IS NOT NULL ORDER BY deleted_at DESC, id"
        }
    };
    let mut rows = connection.query(sql, [workspace_id]).await?;
    let mut folders = Vec::new();
    while let Some(row) = rows.next().await? {
        folders.push(Folder {
            id: row.get(0)?,
            workspace_id: row.get(1)?,
            parent_id: row.get(2)?,
            name: row.get(3)?,
            created_at: row.get(4)?,
            deleted_at: row.get(5)?,
        });
    }
    Ok(folders)
}

/// Renames an active folder within its workspace.
///
/// # Errors
///
/// Returns an error if the name is blank, the folder is unavailable,
/// or storage fails.
pub async fn rename(
    transaction: &Transaction<'_>,
    workspace_id: &str,
    folder_id: &str,
    name: &str,
) -> Result<()> {
    let name = validate_name(name)?;
    let changed = transaction
        .execute(
            "UPDATE folders SET name = ?3 WHERE workspace_id = ?1 AND id = ?2
             AND EXISTS(SELECT 1 FROM active_folders WHERE workspace_id = ?1 AND id = ?2)",
            params![workspace_id, folder_id, name],
        )
        .await?;
    require_folder_update(changed)?;
    Ok(())
}

/// Moves an active folder to another parent or to the workspace root.
///
/// # Errors
///
/// Returns an error if the folder or parent is unavailable, the move
/// would create a cycle, or storage fails.
pub async fn move_to(
    transaction: &Transaction<'_>,
    workspace_id: &str,
    folder_id: &str,
    parent_id: Option<&str>,
) -> Result<()> {
    if !location_is_active(transaction, workspace_id, Some(folder_id)).await? {
        return Err(WorkspaceError::FolderNotFound);
    }
    require_available_parent(transaction, workspace_id, parent_id).await?;
    if let Some(parent_id) = parent_id
        && exists(
            transaction,
            "WITH RECURSIVE ancestors(id, parent_id) AS (
                 SELECT id, parent_id FROM folders WHERE workspace_id = ?1 AND id = ?2
                 UNION
                 SELECT f.id, f.parent_id FROM folders f JOIN ancestors a ON f.id = a.parent_id
                 WHERE f.workspace_id = ?1
             )
             SELECT EXISTS(SELECT 1 FROM ancestors WHERE id = ?3)",
            params![workspace_id, parent_id, folder_id],
        )
        .await?
    {
        return Err(WorkspaceError::FolderCycle);
    }

    transaction
        .execute(
            "UPDATE folders SET parent_id = ?3 WHERE workspace_id = ?1 AND id = ?2",
            params![workspace_id, folder_id, parent_id],
        )
        .await?;
    Ok(())
}

/// Moves a folder to the trash without changing its descendants.
///
/// # Errors
///
/// Returns an error if the folder is missing or hidden by an ancestor,
/// or storage fails.
pub async fn delete(
    transaction: &Transaction<'_>,
    workspace_id: &str,
    folder_id: &str,
) -> Result<()> {
    let changed = transaction
        .execute(
            "UPDATE folders SET deleted_at = COALESCE(deleted_at, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
             WHERE workspace_id = ?1 AND id = ?2 AND (
                 deleted_at IS NOT NULL OR
                 EXISTS(SELECT 1 FROM active_folders WHERE workspace_id = ?1 AND id = ?2)
             )",
            params![workspace_id, folder_id],
        )
        .await?;
    require_folder_update(changed)?;
    Ok(())
}

/// Restores a folder in its original location and preserves its descendants' states.
///
/// # Errors
///
/// Returns an error if the folder is missing, its workspace or parent
/// must be restored first, or storage fails.
pub async fn restore(
    transaction: &Transaction<'_>,
    workspace_id: &str,
    folder_id: &str,
) -> Result<()> {
    let parent_id = {
        let mut rows = transaction
            .query(
                "SELECT parent_id FROM folders WHERE workspace_id = ?1 AND id = ?2",
                params![workspace_id, folder_id],
            )
            .await?;
        rows.next()
            .await?
            .ok_or(WorkspaceError::FolderNotFound)?
            .get::<Option<String>>(0)?
    };
    require_available_parent(transaction, workspace_id, parent_id.as_deref()).await?;
    transaction
        .execute(
            "UPDATE folders SET deleted_at = NULL WHERE workspace_id = ?1 AND id = ?2",
            params![workspace_id, folder_id],
        )
        .await?;
    Ok(())
}

/// Returns a folder in the trash and all of its descendants, parents first.
///
/// # Errors
///
/// Returns an error if the folder is missing or not itself in the trash,
/// or storage fails.
pub async fn trashed_subtree(
    connection: &Connection,
    workspace_id: &str,
    folder_id: &str,
) -> Result<Vec<String>> {
    let mut rows = connection
        .query(
            "SELECT deleted_at IS NOT NULL FROM folders WHERE workspace_id = ?1 AND id = ?2",
            params![workspace_id, folder_id],
        )
        .await?;
    let row = rows.next().await?.ok_or(WorkspaceError::FolderNotFound)?;
    if row.get::<i64>(0)? == 0 {
        return Err(WorkspaceError::NotInTrash);
    }
    Ok(subtree(connection, workspace_id, folder_id).await?)
}

/// Returns a folder and all of its descendants, parents first.
///
/// # Errors
///
/// Returns an error if storage fails.
pub async fn subtree(
    connection: &Connection,
    workspace_id: &str,
    folder_id: &str,
) -> turso::Result<Vec<String>> {
    let mut rows = connection
        .query(
            "WITH RECURSIVE subtree(id, depth) AS (
                 SELECT id, 0 FROM folders WHERE workspace_id = ?1 AND id = ?2
                 UNION ALL
                 SELECT f.id, s.depth + 1 FROM folders f
                 JOIN subtree s ON f.workspace_id = ?1 AND f.parent_id = s.id
             )
             SELECT id FROM subtree ORDER BY depth, id",
            params![workspace_id, folder_id],
        )
        .await?;
    let mut ids = Vec::new();
    while let Some(row) = rows.next().await? {
        ids.push(row.get::<String>(0)?);
    }
    Ok(ids)
}

/// Permanently deletes folders listed parents first, children before parents.
///
/// The caller must remove the documents in these folders first, in the same
/// transaction.
///
/// # Errors
///
/// Returns an error if a folder still has dependent rows or storage fails.
pub async fn purge(
    transaction: &Transaction<'_>,
    workspace_id: &str,
    folder_ids: &[String],
) -> turso::Result<()> {
    for folder_id in folder_ids.iter().rev() {
        transaction
            .execute(
                "DELETE FROM folders WHERE workspace_id = ?1 AND id = ?2",
                params![workspace_id, folder_id.as_str()],
            )
            .await?;
    }
    Ok(())
}

async fn require_available_parent(
    connection: &Connection,
    workspace_id: &str,
    parent_id: Option<&str>,
) -> Result<()> {
    if !location_is_active(connection, workspace_id, parent_id).await? {
        return Err(match parent_id {
            Some(_) => WorkspaceError::ParentUnavailable,
            None => WorkspaceError::WorkspaceNotFound,
        });
    }
    Ok(())
}

fn require_folder_update(changed: u64) -> Result<()> {
    if changed == 0 {
        return Err(WorkspaceError::FolderNotFound);
    }
    Ok(())
}
