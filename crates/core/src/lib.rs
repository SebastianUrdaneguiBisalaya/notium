//! Application operations that coordinate the backend domains.

pub mod attachments;
pub mod canvases;
pub mod documents;
pub mod import;
pub mod maintenance;
/// Portable exports of notes, canvases, and workspaces.
pub mod export {
    pub use notium_export::{
        ExportError, ExportSummary, export_canvas, export_document, export_workspace,
    };
}
/// Queries for links between notes and canvases, backlinks, and the workspace graph.
pub mod links {
    pub use notium_links::{
        GraphEdge, GraphNode, GraphNodeKind, ItemLink, ItemLinks, LinkItemKind, LinkStatus,
        WorkspaceGraph, canvas_links, document_links, workspace_graph,
    };
}
mod grouping;
pub mod preferences;
/// Ranked search over the notes and canvases of a workspace.
pub mod search {
    pub use notium_search::{
        DEFAULT_RESULTS, MAX_RESULTS, SearchError, SearchItemKind, SearchPart, SearchResult, search,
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
        if version == 9 {
            notium_documents::reindex(transaction).await?;
            notium_canvases::reindex(transaction).await?;
        }
        if version == 10 {
            notium_canvases::backfill_references(transaction).await?;
        }
        // The link index of every earlier version is rebuilt with the links table.
        if version == 11 {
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
