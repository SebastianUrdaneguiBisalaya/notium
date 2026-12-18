//! Maintenance of the local database file.

use serde::Serialize;
use specta::Type;

use crate::Database;

/// A failure from a maintenance operation.
#[derive(Debug, thiserror::Error, Serialize, Type)]
#[serde(tag = "code", content = "detail", rename_all = "camelCase")]
pub enum MaintenanceError {
    /// Turso could not complete the operation.
    #[error("Database operation failed: {0}")]
    Database(String),
}

impl From<turso::Error> for MaintenanceError {
    fn from(error: turso::Error) -> Self {
        Self::Database(error.to_string())
    }
}

/// Shrinks the database file by releasing the space left by permanent deletions.
///
/// # Errors
///
/// Returns an error if another operation is using the database or Turso
/// cannot rebuild the file.
pub async fn compact(database: &Database) -> Result<(), MaintenanceError> {
    Ok(notium_db::compact(database).await?)
}
