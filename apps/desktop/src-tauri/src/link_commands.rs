use notium_core::{
    Database,
    documents::DocumentError,
    links::{self, DocumentLinks, WorkspaceGraph},
};
use tauri::State;

#[tauri::command]
pub async fn get_document_links(
    database: State<'_, Database>,
    workspace_id: String,
    document_id: String,
) -> Result<DocumentLinks, DocumentError> {
    links::document_links(&database, &workspace_id, &document_id).await
}

#[tauri::command]
pub async fn get_workspace_graph(
    database: State<'_, Database>,
    workspace_id: String,
) -> Result<WorkspaceGraph, DocumentError> {
    links::workspace_graph(&database, &workspace_id).await
}
