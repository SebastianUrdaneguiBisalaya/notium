use std::path::PathBuf;

use notium_core::{
    Database,
    canvases::{
        self, Canvas, CanvasContent, CanvasError, CanvasSummary, CanvasTarget, Viewport,
        cards::{self, CardConversion},
        history::{self, CanvasRevision, CanvasRevisionSummary},
        import,
        saving::{CanvasDraft, CanvasSaveOutcome, CanvasSaveQueue, CanvasSaveTarget},
    },
    workspaces::LibraryView,
};
use tauri::State;

#[tauri::command]
pub async fn create_canvas(
    database: State<'_, Database>,
    workspace_id: String,
    folder_id: Option<String>,
    title: String,
    content: CanvasContent,
) -> Result<Canvas, CanvasError> {
    canvases::create(
        &database,
        &workspace_id,
        folder_id.as_deref(),
        &title,
        &content,
    )
    .await
}

#[tauri::command]
pub async fn import_canvas(
    database: State<'_, Database>,
    workspace_id: String,
    folder_id: Option<String>,
    source_path: PathBuf,
) -> Result<Canvas, CanvasError> {
    import::import_canvas(&database, &workspace_id, folder_id.as_deref(), &source_path).await
}

#[tauri::command]
pub async fn list_canvases(
    database: State<'_, Database>,
    workspace_id: String,
    view: LibraryView,
) -> Result<Vec<CanvasSummary>, CanvasError> {
    canvases::list(&database, &workspace_id, view).await
}

#[tauri::command]
pub async fn get_canvas(
    database: State<'_, Database>,
    workspace_id: String,
    canvas_id: String,
) -> Result<Canvas, CanvasError> {
    canvases::get(&database, &workspace_id, &canvas_id).await
}

#[tauri::command]
pub async fn list_referencing_canvases(
    database: State<'_, Database>,
    workspace_id: String,
    target: CanvasTarget,
) -> Result<Vec<CanvasSummary>, CanvasError> {
    canvases::referencing(&database, &workspace_id, &target).await
}

#[tauri::command]
pub async fn save_canvas(
    database: State<'_, Database>,
    workspace_id: String,
    canvas_id: String,
    expected_revision: i32,
    title: String,
    content: CanvasContent,
) -> Result<Canvas, CanvasError> {
    canvases::save(
        &database,
        &workspace_id,
        &canvas_id,
        expected_revision,
        &title,
        &content,
    )
    .await
}

#[tauri::command]
pub async fn convert_canvas_card(
    database: State<'_, Database>,
    workspace_id: String,
    canvas_id: String,
    node_id: String,
    expected_revision: i32,
    title: String,
) -> Result<CardConversion, CanvasError> {
    cards::convert_card(
        &database,
        &workspace_id,
        &canvas_id,
        &node_id,
        expected_revision,
        &title,
    )
    .await
}

#[tauri::command]
pub async fn move_canvas(
    database: State<'_, Database>,
    workspace_id: String,
    canvas_id: String,
    folder_id: Option<String>,
) -> Result<(), CanvasError> {
    canvases::move_to(&database, &workspace_id, &canvas_id, folder_id.as_deref()).await
}

#[tauri::command]
pub async fn delete_canvas(
    database: State<'_, Database>,
    workspace_id: String,
    canvas_id: String,
) -> Result<(), CanvasError> {
    canvases::delete(&database, &workspace_id, &canvas_id).await
}

#[tauri::command]
pub async fn restore_canvas(
    database: State<'_, Database>,
    workspace_id: String,
    canvas_id: String,
) -> Result<(), CanvasError> {
    canvases::restore(&database, &workspace_id, &canvas_id).await
}

#[tauri::command]
pub async fn set_canvas_viewport(
    database: State<'_, Database>,
    workspace_id: String,
    canvas_id: String,
    viewport: Viewport,
) -> Result<(), CanvasError> {
    canvases::set_viewport(&database, &workspace_id, &canvas_id, viewport).await
}

#[tauri::command]
pub async fn submit_canvas_save(
    queue: State<'_, CanvasSaveQueue>,
    target: CanvasSaveTarget,
    draft: CanvasDraft,
) -> Result<CanvasSaveOutcome, CanvasError> {
    queue.submit(target, draft).await
}

#[tauri::command]
pub async fn flush_canvas_save(
    queue: State<'_, CanvasSaveQueue>,
    target: CanvasSaveTarget,
) -> Result<Option<CanvasSaveOutcome>, CanvasError> {
    queue.flush(&target).await
}

#[tauri::command]
pub async fn list_canvas_revisions(
    database: State<'_, Database>,
    workspace_id: String,
    canvas_id: String,
) -> Result<Vec<CanvasRevisionSummary>, CanvasError> {
    history::list(&database, &workspace_id, &canvas_id).await
}

#[tauri::command]
pub async fn get_canvas_revision(
    database: State<'_, Database>,
    workspace_id: String,
    canvas_id: String,
    revision: i32,
) -> Result<CanvasRevision, CanvasError> {
    history::get(&database, &workspace_id, &canvas_id, revision).await
}

#[tauri::command]
pub async fn restore_canvas_revision(
    database: State<'_, Database>,
    workspace_id: String,
    canvas_id: String,
    source_revision: i32,
    expected_revision: i32,
) -> Result<Canvas, CanvasError> {
    history::restore(
        &database,
        &workspace_id,
        &canvas_id,
        source_revision,
        expected_revision,
    )
    .await
}
