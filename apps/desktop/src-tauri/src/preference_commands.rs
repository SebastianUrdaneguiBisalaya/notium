use notium_core::{
    Database,
    preferences::{self, Preferences, PreferencesError, PreferencesInput},
};
use tauri::State;

#[tauri::command]
pub async fn get_preferences(
    database: State<'_, Database>,
) -> Result<Preferences, PreferencesError> {
    preferences::get(&database).await
}

#[tauri::command]
pub async fn update_preferences(
    database: State<'_, Database>,
    input: PreferencesInput,
) -> Result<Preferences, PreferencesError> {
    preferences::update(&database, &input).await
}

#[tauri::command]
pub async fn complete_onboarding(
    database: State<'_, Database>,
    input: PreferencesInput,
) -> Result<Preferences, PreferencesError> {
    preferences::complete_onboarding(&database, &input).await
}
