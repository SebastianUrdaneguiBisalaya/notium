use notium_core::{
    Database,
    canvases::CanvasError,
    documents::DocumentError,
    links::{self, ItemLinks, WorkspaceGraph},
};
use tauri::State;

#[tauri::command]
pub async fn get_document_links(
    database: State<'_, Database>,
    workspace_id: String,
    document_id: String,
) -> Result<ItemLinks, DocumentError> {
    links::document_links(&database, &workspace_id, &document_id).await
}

#[tauri::command]
pub async fn get_canvas_links(
    database: State<'_, Database>,
    workspace_id: String,
    canvas_id: String,
) -> Result<ItemLinks, CanvasError> {
    links::canvas_links(&database, &workspace_id, &canvas_id).await
}

#[tauri::command]
pub async fn get_workspace_graph(
    database: State<'_, Database>,
    workspace_id: String,
) -> Result<WorkspaceGraph, DocumentError> {
    links::workspace_graph(&database, &workspace_id).await
}
