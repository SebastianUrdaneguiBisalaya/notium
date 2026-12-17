use notium_core::{
    Database,
    documents::{
        Document, DocumentError,
        history::{self, DocumentRevision, RevisionComparison, RevisionSummary},
        saving::{DocumentDraft, SaveOutcome, SaveQueue, SaveTarget},
    },
};
use tauri::State;

#[tauri::command]
pub async fn submit_document_save(
    queue: State<'_, SaveQueue>,
    target: SaveTarget,
    draft: DocumentDraft,
) -> Result<SaveOutcome, DocumentError> {
    queue.submit(target, draft).await
}

#[tauri::command]
pub async fn flush_document_save(
    queue: State<'_, SaveQueue>,
    target: SaveTarget,
) -> Result<Option<SaveOutcome>, DocumentError> {
    queue.flush(&target).await
}

#[tauri::command]
pub async fn list_document_revisions(
    database: State<'_, Database>,
    workspace_id: String,
    document_id: String,
) -> Result<Vec<RevisionSummary>, DocumentError> {
    history::list(&database, &workspace_id, &document_id).await
}

#[tauri::command]
pub async fn get_document_revision(
    database: State<'_, Database>,
    workspace_id: String,
    document_id: String,
    revision: i32,
) -> Result<DocumentRevision, DocumentError> {
    history::get(&database, &workspace_id, &document_id, revision).await
}

#[tauri::command]
pub async fn compare_document_revisions(
    database: State<'_, Database>,
    workspace_id: String,
    document_id: String,
    from_revision: i32,
    to_revision: i32,
) -> Result<RevisionComparison, DocumentError> {
    history::compare(
        &database,
        &workspace_id,
        &document_id,
        from_revision,
        to_revision,
    )
    .await
}

#[tauri::command]
pub async fn restore_document_revision(
    database: State<'_, Database>,
    workspace_id: String,
    document_id: String,
    source_revision: i32,
    expected_revision: i32,
) -> Result<Document, DocumentError> {
    history::restore(
        &database,
        &workspace_id,
        &document_id,
        source_revision,
        expected_revision,
    )
    .await
}
