//! History queries and restoration coordinated with active links.

pub use notium_documents::history::{
    DocumentRevision, MarkdownChange, RevisionComparison, RevisionSummary, compare, get, list,
};
use notium_documents::{history::read_revision, read_active, require_current_revision};

use crate::{Database, write};

use super::{Document, Result, RevisionKind, append_revision};

/// Appends a historical snapshot and updates active links.
///
/// # Errors
///
/// Returns an error if the note or source revision is unavailable, the expected
/// revision is stale, or storage fails.
pub async fn restore(
    database: &Database,
    workspace_id: &str,
    document_id: &str,
    source_revision: i32,
    expected_revision: i32,
) -> Result<Document> {
    write(database, async |transaction| {
        let current = read_active(transaction, workspace_id, document_id).await?;
        require_current_revision(current.summary.revision, expected_revision)?;
        let source = read_revision(transaction, document_id, source_revision).await?;
        append_revision(
            transaction,
            &current.summary,
            &source.summary.title,
            &source.markdown,
            RevisionKind::Restore,
        )
        .await
    })
    .await
}
