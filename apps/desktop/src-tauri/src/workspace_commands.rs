use notium_core::{
    Database,
    workspaces::{self, LibraryView, Workspace, WorkspaceError, folders, folders::Folder},
};
use tauri::State;

#[tauri::command]
pub async fn create_workspace(
    database: State<'_, Database>,
    name: String,
) -> Result<Workspace, WorkspaceError> {
    workspaces::create(&database, &name).await
}

#[tauri::command]
pub async fn list_workspaces(
    database: State<'_, Database>,
    view: LibraryView,
) -> Result<Vec<Workspace>, WorkspaceError> {
    workspaces::list(&database, view).await
}

#[tauri::command]
pub async fn rename_workspace(
    database: State<'_, Database>,
    workspace_id: String,
    name: String,
) -> Result<(), WorkspaceError> {
    workspaces::rename(&database, &workspace_id, &name).await
}

#[tauri::command]
pub async fn delete_workspace(
    database: State<'_, Database>,
    workspace_id: String,
) -> Result<(), WorkspaceError> {
    workspaces::delete(&database, &workspace_id).await
}

#[tauri::command]
pub async fn restore_workspace(
    database: State<'_, Database>,
    workspace_id: String,
) -> Result<(), WorkspaceError> {
    workspaces::restore(&database, &workspace_id).await
}

#[tauri::command]
pub async fn create_folder(
    database: State<'_, Database>,
    workspace_id: String,
    parent_id: Option<String>,
    name: String,
) -> Result<Folder, WorkspaceError> {
    folders::create(&database, &workspace_id, parent_id.as_deref(), &name).await
}

#[tauri::command]
pub async fn list_folders(
    database: State<'_, Database>,
    workspace_id: String,
    view: LibraryView,
) -> Result<Vec<Folder>, WorkspaceError> {
    folders::list(&database, &workspace_id, view).await
}

#[tauri::command]
pub async fn rename_folder(
    database: State<'_, Database>,
    workspace_id: String,
    folder_id: String,
    name: String,
) -> Result<(), WorkspaceError> {
    folders::rename(&database, &workspace_id, &folder_id, &name).await
}

#[tauri::command]
pub async fn move_folder(
    database: State<'_, Database>,
    workspace_id: String,
    folder_id: String,
    parent_id: Option<String>,
) -> Result<(), WorkspaceError> {
    folders::move_to(&database, &workspace_id, &folder_id, parent_id.as_deref()).await
}

#[tauri::command]
pub async fn delete_folder(
    database: State<'_, Database>,
    workspace_id: String,
    folder_id: String,
) -> Result<(), WorkspaceError> {
    folders::delete(&database, &workspace_id, &folder_id).await
}

#[tauri::command]
pub async fn restore_folder(
    database: State<'_, Database>,
    workspace_id: String,
    folder_id: String,
) -> Result<(), WorkspaceError> {
    folders::restore(&database, &workspace_id, &folder_id).await
}
