use std::path::PathBuf;

use notium_core::{
    Database,
    attachments::AttachmentStore,
    export::{self, ExportError, ExportSummary},
};
use tauri::State;

#[tauri::command]
pub async fn export_document(
    database: State<'_, Database>,
    store: State<'_, AttachmentStore>,
    workspace_id: String,
    document_id: String,
    destination: PathBuf,
) -> Result<ExportSummary, ExportError> {
    export::export_document(&database, &store, &workspace_id, &document_id, &destination).await
}

#[tauri::command]
pub async fn export_workspace(
    database: State<'_, Database>,
    store: State<'_, AttachmentStore>,
    workspace_id: String,
    destination: PathBuf,
) -> Result<ExportSummary, ExportError> {
    export::export_workspace(&database, &store, &workspace_id, &destination).await
}
