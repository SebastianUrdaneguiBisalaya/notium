use notium_core::{
    Database,
    search::{self, SearchError, SearchResult},
};
use tauri::State;

#[tauri::command]
pub async fn search_workspace(
    database: State<'_, Database>,
    workspace_id: String,
    query: String,
    limit: Option<u32>,
) -> Result<Vec<SearchResult>, SearchError> {
    search::search(&database, &workspace_id, &query, limit).await
}
