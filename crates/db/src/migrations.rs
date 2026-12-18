use std::time::Duration;

use turso::{
    Connection, Result,
    transaction::{Transaction, TransactionBehavior},
};

// Append new migrations in version order. The first migration creates the ledger.
const MIGRATIONS: &[&str] = &[
    include_str!("../migrations/0001_initialize.sql"),
    include_str!("../migrations/0002_workspaces_and_folders.sql"),
    include_str!("../migrations/0003_documents_and_revisions.sql"),
    include_str!("../migrations/0004_document_links.sql"),
    include_str!("../migrations/0005_attachments.sql"),
    include_str!("../migrations/0006_utc_timestamps.sql"),
    include_str!("../migrations/0007_preferences.sql"),
    include_str!("../migrations/0008_canvases.sql"),
    include_str!("../migrations/0009_search.sql"),
    include_str!("../migrations/0010_canvas_references.sql"),
    include_str!("../migrations/0011_links.sql"),
];

pub(crate) async fn apply(
    connection: &mut Connection,
    after_migration: impl AsyncFn(i64, &Transaction<'_>) -> Result<()>,
) -> Result<()> {
    connection.busy_timeout(Duration::from_secs(5))?;
    apply_migrations(connection, MIGRATIONS, after_migration).await
}

async fn apply_migrations(
    connection: &mut Connection,
    migrations: &[&str],
    after_migration: impl AsyncFn(i64, &Transaction<'_>) -> Result<()>,
) -> Result<()> {
    let transaction = connection
        .transaction_with_behavior(TransactionBehavior::Immediate)
        .await?;
    if let Err(error) = apply_pending(&transaction, migrations, after_migration).await {
        return match transaction.finish().await {
            Ok(()) => Err(error),
            Err(rollback_error) => Err(turso::Error::BatchRollbackFailed {
                error: Box::new(error),
                rollback_error: Box::new(rollback_error),
            }),
        };
    }
    transaction.commit().await
}

async fn apply_pending(
    transaction: &Transaction<'_>,
    migrations: &[&str],
    after_migration: impl AsyncFn(i64, &Transaction<'_>) -> Result<()>,
) -> Result<()> {
    let version = current_version(transaction).await?;
    let latest_version = migrations.len() as i64;

    if !(0..=latest_version).contains(&version) {
        return Err(turso::Error::Misuse(format!(
            "Notium cannot open database schema version {version} with migrations through {latest_version}"
        )));
    }

    for (next_version, sql) in (1..=latest_version).zip(migrations).skip(version as usize) {
        transaction.execute_batch(sql).await?;
        after_migration(next_version, transaction).await?;
        transaction
            .execute(
                "INSERT INTO schema_migrations (version) VALUES (?1)",
                [next_version],
            )
            .await?;
    }

    Ok(())
}

async fn current_version(connection: &Connection) -> Result<i64> {
    let row = connection
        .prepare(
            "SELECT EXISTS(
                SELECT 1 FROM sqlite_schema WHERE type = 'table' AND name = 'schema_migrations'
            )",
        )
        .await?
        .query_row(())
        .await?;
    if row.get::<i64>(0)? == 0 {
        return Ok(0);
    }

    connection
        .prepare("SELECT COALESCE(MAX(version), 0) FROM schema_migrations")
        .await?
        .query_row(())
        .await?
        .get(0)
}

#[cfg(test)]
mod tests {
    use std::error::Error;

    use super::*;
    use crate::{initialize, open_local};

    async fn no_backfill(_version: i64, _transaction: &Transaction<'_>) -> Result<()> {
        Ok(())
    }

    #[test]
    fn initializes_and_reopens_the_application_database() -> std::result::Result<(), Box<dyn Error>>
    {
        let temporary_directory = tempfile::tempdir()?;
        let app_data = temporary_directory.path().join("app-data");
        tokio::runtime::Builder::new_current_thread()
            .build()?
            .block_on(async {
                for _ in 0..2 {
                    let database = initialize(&app_data, no_backfill).await?;
                    assert_eq!(
                        current_version(&database.connect()?).await?,
                        MIGRATIONS.len() as i64,
                    );
                }
                assert!(app_data.join("notium.db").is_file());
                Ok(())
            })
    }

    #[test]
    fn failed_upgrade_rolls_back_and_can_be_retried() -> std::result::Result<(), Box<dyn Error>> {
        tokio::runtime::Builder::new_current_thread()
            .build()?
            .block_on(async {
                let database = open_local(":memory:").await?;
                let mut connection = database.connect()?;
                let baseline = &MIGRATIONS[..1];
                apply_migrations(&mut connection, baseline, no_backfill).await?;

                let migrations = [
                    MIGRATIONS[0],
                    "CREATE TABLE sample (value INTEGER); INSERT INTO sample VALUES (42);",
                    "INSERT INTO sample VALUES (missing_column);",
                ];
                assert!(
                    apply_migrations(&mut connection, &migrations, no_backfill)
                        .await
                        .is_err()
                );
                assert_eq!(current_version(&connection).await?, 1);

                let migrations = [MIGRATIONS[0], migrations[1]];
                apply_migrations(&mut connection, &migrations, no_backfill).await?;
                assert_eq!(current_version(&connection).await?, 2);
                assert!(
                    apply_migrations(&mut connection, baseline, no_backfill)
                        .await
                        .is_err()
                );
                Ok(())
            })
    }
}
