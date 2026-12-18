use notium_core::{
    Database,
    attachments::{self, AttachmentError, AttachmentStore},
    canvases::{self, CanvasError},
    documents::{self, DocumentError},
    maintenance::{self, MaintenanceError},
    workspaces::{self, WorkspaceError, folders},
};
use tauri::State;

#[tauri::command]
pub async fn permanently_delete_document(
    database: State<'_, Database>,
    workspace_id: String,
    document_id: String,
) -> Result<(), DocumentError> {
    documents::purge(&database, &workspace_id, &document_id).await
}

#[tauri::command]
pub async fn permanently_delete_canvas(
    database: State<'_, Database>,
    workspace_id: String,
    canvas_id: String,
) -> Result<(), CanvasError> {
    canvases::purge(&database, &workspace_id, &canvas_id).await
}

#[tauri::command]
pub async fn permanently_delete_folder(
    database: State<'_, Database>,
    workspace_id: String,
    folder_id: String,
) -> Result<(), WorkspaceError> {
    folders::purge(&database, &workspace_id, &folder_id).await
}

#[tauri::command]
pub async fn permanently_delete_workspace(
    database: State<'_, Database>,
    store: State<'_, AttachmentStore>,
    workspace_id: String,
) -> Result<(), WorkspaceError> {
    workspaces::purge(&database, &store, &workspace_id).await
}

#[tauri::command]
pub async fn permanently_delete_attachment(
    database: State<'_, Database>,
    store: State<'_, AttachmentStore>,
    workspace_id: String,
    attachment_id: String,
) -> Result<(), AttachmentError> {
    attachments::purge(&database, &store, &workspace_id, &attachment_id).await
}

#[tauri::command]
pub async fn compact_database(database: State<'_, Database>) -> Result<(), MaintenanceError> {
    maintenance::compact(&database).await
}
