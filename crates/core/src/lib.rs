//! Application operations that coordinate the backend domains.

/// Local attachment storage, access, and recovery.
pub mod attachments {
    pub use notium_attachments::{
        Attachment, AttachmentError, AttachmentFile, AttachmentStore, REFERENCE_PREFIX, attach,
        delete, list, open, recover, reference, restore,
    };
}
pub mod documents;
/// Portable Markdown exports of notes and workspaces.
pub mod export {
    pub use notium_export::{ExportError, ExportSummary, export_document, export_workspace};
}
/// Queries for document links and the workspace graph.
pub mod links {
    pub use notium_links::{
        DocumentLink, DocumentLinks, GraphEdge, GraphNode, LinkStatus, WorkspaceGraph,
        document_links, workspace_graph,
    };
}
pub mod workspaces;

use std::{io, path::Path};

pub use notium_db::Database;
use turso::transaction::{Transaction, TransactionBehavior};

/// Opens a local database and applies schema and data migrations.
///
/// # Errors
///
/// Returns an error if the database cannot be opened or upgraded.
pub async fn initialize(app_data_dir: &Path) -> io::Result<Database> {
    notium_db::initialize(app_data_dir, async |version, transaction| {
        if version == 4 {
            notium_links::backfill(transaction).await?;
        }
        Ok(())
    })
    .await
}

async fn write<T, E: From<turso::Error>>(
    database: &Database,
    operation: impl AsyncFnOnce(&Transaction<'_>) -> Result<T, E>,
) -> Result<T, E> {
    let mut connection = notium_db::connect(database).await?;
    let transaction = connection
        .transaction_with_behavior(TransactionBehavior::Immediate)
        .await?;
    let result = operation(&transaction).await?;
    transaction.commit().await?;
    Ok(result)
}
