//! Interface preferences stored in the local database.

pub use notium_preferences::{
    Language, Preferences, PreferencesError, PreferencesInput, ThemeMode,
};

use crate::{Database, write};

/// Reads the stored interface preferences.
///
/// # Errors
///
/// Returns an error if storage fails.
pub async fn get(database: &Database) -> Result<Preferences, PreferencesError> {
    let connection = notium_db::connect(database).await?;
    notium_preferences::get(&connection).await
}

/// Validates and stores every interface preference in one transaction.
///
/// # Errors
///
/// Returns an error if the time zone or palette is invalid, leaving the stored
/// preferences unchanged, or if storage fails.
pub async fn update(
    database: &Database,
    input: &PreferencesInput,
) -> Result<Preferences, PreferencesError> {
    write(database, async |transaction| {
        notium_preferences::update(transaction, input).await
    })
    .await
}

/// Saves preferences and completes first-run setup atomically.
///
/// # Errors
/// Returns an error if validation or storage fails, leaving setup incomplete.
pub async fn complete_onboarding(
    database: &Database,
    input: &PreferencesInput,
) -> Result<Preferences, PreferencesError> {
    write(database, async |transaction| {
        notium_preferences::complete_onboarding(transaction, input).await
    })
    .await
}
