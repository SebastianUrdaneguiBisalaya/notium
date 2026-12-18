//! Local Turso connections and transactional schema migrations.

mod migrations;

use std::{fs, io, path::Path, time::Duration};

pub use turso::Database;
use turso::{Builder, Connection, IntoParams, transaction::Transaction};

/// Creates the application data directory and opens its migrated database.
///
/// The callback runs after each pending SQL migration, within the transaction
/// that applies it and records its version.
///
/// # Errors
///
/// Returns an error if the directory cannot be created, the database path is
/// not valid UTF-8, or Turso cannot open or migrate the database.
pub async fn initialize(
    app_data_dir: &Path,
    after_migration: impl AsyncFn(i64, &Transaction<'_>) -> turso::Result<()>,
) -> io::Result<Database> {
    let path = app_data_dir.join("notium.db");
    let database_path = path
        .to_str()
        .ok_or_else(|| io::Error::new(io::ErrorKind::InvalidInput, "database path is not UTF-8"))?;
    fs::create_dir_all(app_data_dir)?;

    let database = open_local(database_path).await.map_err(io::Error::other)?;
    let mut connection = database.connect().map_err(io::Error::other)?;
    migrations::apply(&mut connection, after_migration)
        .await
        .map_err(io::Error::other)?;
    Ok(database)
}

/// Opens a local database file without a remote connection.
///
/// Turso's experimental `VACUUM` support is enabled so [`compact`] can
/// release the space left by permanent deletions.
///
/// # Errors
///
/// Returns the Turso error if the database cannot be opened.
pub async fn open_local(path: &str) -> turso::Result<Database> {
    Builder::new_local(path)
        .experimental_vacuum(true)
        .build()
        .await
}

/// Rebuilds the database file so it releases the space freed by deleted rows.
///
/// Deleted rows leave free pages that later writes reuse, but the file only
/// shrinks after compaction. It rewrites the whole file, so run it on demand,
/// such as after emptying the trash, not after every change.
///
/// # Errors
///
/// Returns an error if another transaction is open or Turso cannot rebuild
/// the file.
pub async fn compact(database: &Database) -> turso::Result<()> {
    connect(database).await?.execute("VACUUM", ()).await?;
    Ok(())
}

/// Opens a connection with Notium's foreign-key and lock settings.
///
/// # Errors
///
/// Returns an error if Turso cannot open or configure the connection.
pub async fn connect(database: &Database) -> turso::Result<Connection> {
    let connection = database.connect()?;
    connection.busy_timeout(Duration::from_secs(5))?;
    connection.execute("PRAGMA foreign_keys = ON", ()).await?;
    Ok(connection)
}

/// Evaluates a parameterized query whose first column is an SQL boolean.
///
/// # Errors
///
/// Returns an error if the query fails or its result cannot be read.
pub async fn exists(
    connection: &Connection,
    sql: &str,
    parameters: impl IntoParams,
) -> turso::Result<bool> {
    let row = connection.prepare(sql).await?.query_row(parameters).await?;
    Ok(row.get::<i64>(0)? != 0)
}
