//! Local Turso storage for Notium documents and their revision history.

mod migrations;
pub mod workspaces;

use std::{fs, io, path::Path};

use turso::Builder;
pub use turso::Database;

/// Creates the application data directory and opens its migrated database.
///
/// # Errors
///
/// Returns an error if the directory cannot be created, the database path is
/// not valid UTF-8, or Turso cannot open or migrate the database.
pub async fn initialize(app_data_dir: &Path) -> io::Result<Database> {
    let path = app_data_dir.join("notium.db");
    let database_path = path
        .to_str()
        .ok_or_else(|| io::Error::new(io::ErrorKind::InvalidInput, "database path is not UTF-8"))?;
    fs::create_dir_all(app_data_dir)?;

    let database = open_local(database_path).await.map_err(io::Error::other)?;
    let mut connection = database.connect().map_err(io::Error::other)?;
    migrations::apply(&mut connection)
        .await
        .map_err(io::Error::other)?;
    Ok(database)
}

/// Opens a local database file without a remote connection.
///
/// # Errors
///
/// Returns the Turso error if the database cannot be opened.
pub async fn open_local(path: &str) -> turso::Result<Database> {
    Builder::new_local(path).build().await
}
