use std::{io::Cursor, path::PathBuf};

use notium_core::{
    Database,
    attachments::{self, Attachment, AttachmentError, AttachmentFile, AttachmentStore},
    documents::{Document, DocumentError, import},
    import::{self as folder_import, ImportError, ImportSummary},
    workspaces::LibraryView,
};
use tauri::State;

#[tauri::command]
pub async fn attach_file(
    database: State<'_, Database>,
    store: State<'_, AttachmentStore>,
    workspace_id: String,
    source_path: PathBuf,
) -> Result<Attachment, AttachmentError> {
    attachments::attach(&database, &store, &workspace_id, &source_path).await
}

#[tauri::command]
pub async fn attach_bytes(
    database: State<'_, Database>,
    store: State<'_, AttachmentStore>,
    workspace_id: String,
    file_name: String,
    bytes: Vec<u8>,
) -> Result<Attachment, AttachmentError> {
    let content = Cursor::new(bytes);
    attachments::attach_reader(&database, &store, &workspace_id, &file_name, content).await
}

#[tauri::command]
pub async fn list_attachments(
    database: State<'_, Database>,
    workspace_id: String,
    view: LibraryView,
) -> Result<Vec<Attachment>, AttachmentError> {
    attachments::list(&database, &workspace_id, view).await
}

#[tauri::command]
pub async fn open_attachment(
    database: State<'_, Database>,
    store: State<'_, AttachmentStore>,
    workspace_id: String,
    attachment_id: String,
) -> Result<AttachmentFile, AttachmentError> {
    attachments::open(&database, &store, &workspace_id, &attachment_id).await
}

#[tauri::command]
pub async fn delete_attachment(
    database: State<'_, Database>,
    workspace_id: String,
    attachment_id: String,
) -> Result<(), AttachmentError> {
    attachments::delete(&database, &workspace_id, &attachment_id).await
}

#[tauri::command]
pub async fn restore_attachment(
    database: State<'_, Database>,
    workspace_id: String,
    attachment_id: String,
) -> Result<(), AttachmentError> {
    attachments::restore(&database, &workspace_id, &attachment_id).await
}

#[tauri::command]
pub async fn import_markdown(
    database: State<'_, Database>,
    workspace_id: String,
    folder_id: Option<String>,
    source_path: PathBuf,
) -> Result<Document, DocumentError> {
    import::import_markdown(&database, &workspace_id, folder_id.as_deref(), &source_path).await
}

#[tauri::command]
pub async fn import_folder(
    database: State<'_, Database>,
    store: State<'_, AttachmentStore>,
    workspace_id: String,
    folder_id: Option<String>,
    source_directory: PathBuf,
) -> Result<ImportSummary, ImportError> {
    folder_import::import_folder(
        &database,
        &store,
        &workspace_id,
        folder_id.as_deref(),
        &source_directory,
    )
    .await
}
