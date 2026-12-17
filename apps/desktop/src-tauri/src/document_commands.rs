use notium_core::{
    Database,
    documents::{self, Document, DocumentError, DocumentSummary},
    workspaces::LibraryView,
};
use tauri::State;

#[tauri::command]
pub async fn create_document(
    database: State<'_, Database>,
    workspace_id: String,
    folder_id: Option<String>,
    title: String,
    markdown: String,
) -> Result<Document, DocumentError> {
    documents::create(
        &database,
        &workspace_id,
        folder_id.as_deref(),
        &title,
        &markdown,
    )
    .await
}

#[tauri::command]
pub async fn list_documents(
    database: State<'_, Database>,
    workspace_id: String,
    view: LibraryView,
) -> Result<Vec<DocumentSummary>, DocumentError> {
    documents::list(&database, &workspace_id, view).await
}

#[tauri::command]
pub async fn get_document(
    database: State<'_, Database>,
    workspace_id: String,
    document_id: String,
) -> Result<Document, DocumentError> {
    documents::get(&database, &workspace_id, &document_id).await
}

#[tauri::command]
pub async fn save_document(
    database: State<'_, Database>,
    workspace_id: String,
    document_id: String,
    expected_revision: i32,
    title: String,
    markdown: String,
) -> Result<Document, DocumentError> {
    documents::save(
        &database,
        &workspace_id,
        &document_id,
        expected_revision,
        &title,
        &markdown,
    )
    .await
}

#[tauri::command]
pub async fn move_document(
    database: State<'_, Database>,
    workspace_id: String,
    document_id: String,
    folder_id: Option<String>,
) -> Result<(), DocumentError> {
    documents::move_to(&database, &workspace_id, &document_id, folder_id.as_deref()).await
}

#[tauri::command]
pub async fn delete_document(
    database: State<'_, Database>,
    workspace_id: String,
    document_id: String,
) -> Result<(), DocumentError> {
    documents::delete(&database, &workspace_id, &document_id).await
}

#[tauri::command]
pub async fn restore_document(
    database: State<'_, Database>,
    workspace_id: String,
    document_id: String,
) -> Result<(), DocumentError> {
    documents::restore(&database, &workspace_id, &document_id).await
}
