//! Local Turso access for indexes and derived data.

use turso::{Builder, Database};

/// Opens a local database file without a remote connection.
///
/// # Errors
///
/// Returns the Turso error if the database cannot be opened.
pub async fn open_local(path: &str) -> turso::Result<Database> {
    Builder::new_local(path).build().await
}
