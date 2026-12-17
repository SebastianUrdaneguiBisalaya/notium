//! Queries, comparison, and restoration for immutable document revisions.

use std::time::Duration;

use serde::Serialize;
use similar::{ChangeTag, TextDiff};
use specta::Type;
use turso::{Connection, Row, params, transaction::TransactionBehavior};

use crate::{Database, connect, exists};

use super::{
    Document, DocumentError, Result, RevisionKind, append_revision, read_active,
    require_current_revision,
};

/// Metadata for one saved revision.
#[derive(Debug, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct RevisionSummary {
    /// The revision number within the document.
    pub revision: i32,
    /// Title captured in this revision.
    pub title: String,
    /// UTC timestamp when the revision was recorded.
    pub saved_at: String,
}

impl RevisionSummary {
    fn from_row(row: &Row) -> turso::Result<Self> {
        Ok(Self {
            revision: row.get(0)?,
            title: row.get(1)?,
            saved_at: row.get(2)?,
        })
    }
}

/// A revision with its original Markdown contents.
#[derive(Debug, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct DocumentRevision {
    /// Metadata identifying the revision.
    pub summary: RevisionSummary,
    /// Exact Markdown stored in the revision.
    pub markdown: String,
}

/// A line of Markdown in a comparison, with its original line ending.
#[derive(Debug, PartialEq, Eq, Serialize, Type)]
#[serde(tag = "kind", content = "text", rename_all = "camelCase")]
pub enum MarkdownChange {
    /// Text present in both revisions.
    Unchanged(String),
    /// Text removed from the starting revision.
    Removed(String),
    /// Text added in the destination revision.
    Added(String),
}

/// The title metadata and Markdown changes from one revision to another.
#[derive(Debug, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct RevisionComparison {
    /// The starting revision.
    pub from: RevisionSummary,
    /// The destination revision.
    pub to: RevisionSummary,
    /// Ordered Markdown lines in the comparison.
    pub changes: Vec<MarkdownChange>,
}

/// Lists a document's saved revisions, newest first.
///
/// # Errors
///
/// Returns an error if the document is missing from the workspace or storage fails.
pub async fn list(
    database: &Database,
    workspace_id: &str,
    document_id: &str,
) -> Result<Vec<RevisionSummary>> {
    let connection = connect(database).await?;
    require_document(&connection, workspace_id, document_id).await?;
    let mut rows = connection
        .query(
            "SELECT revision, title, saved_at FROM document_revisions
             WHERE document_id = ?1 ORDER BY revision DESC",
            [document_id],
        )
        .await?;
    let mut revisions = Vec::new();
    while let Some(row) = rows.next().await? {
        revisions.push(RevisionSummary::from_row(&row)?);
    }
    Ok(revisions)
}

/// Reads an exact snapshot from a document's history.
///
/// # Errors
///
/// Returns an error if the document or revision is missing or storage fails.
pub async fn get(
    database: &Database,
    workspace_id: &str,
    document_id: &str,
    revision: i32,
) -> Result<DocumentRevision> {
    let connection = connect(database).await?;
    require_document(&connection, workspace_id, document_id).await?;
    read_revision(&connection, document_id, revision).await
}

/// Compares two saved revisions of the same document.
///
/// # Errors
///
/// Returns an error if the document or either revision is missing or storage fails.
pub async fn compare(
    database: &Database,
    workspace_id: &str,
    document_id: &str,
    from_revision: i32,
    to_revision: i32,
) -> Result<RevisionComparison> {
    let connection = connect(database).await?;
    require_document(&connection, workspace_id, document_id).await?;
    let from = read_revision(&connection, document_id, from_revision).await?;
    let to = read_revision(&connection, document_id, to_revision).await?;
    let diff = TextDiff::configure()
        .timeout(Duration::from_millis(250))
        .diff_lines(from.markdown.as_str(), to.markdown.as_str());
    let changes = diff
        .iter_all_changes()
        .map(|change| {
            let text = change.value().to_owned();
            match change.tag() {
                ChangeTag::Equal => MarkdownChange::Unchanged(text),
                ChangeTag::Delete => MarkdownChange::Removed(text),
                ChangeTag::Insert => MarkdownChange::Added(text),
            }
        })
        .collect();
    Ok(RevisionComparison {
        from: from.summary,
        to: to.summary,
        changes,
    })
}

/// Appends a copy of a historical revision and makes it current.
///
/// # Errors
///
/// Returns an error if the document is inactive, the expected revision is
/// stale, the source revision is missing, or storage fails.
pub async fn restore(
    database: &Database,
    workspace_id: &str,
    document_id: &str,
    source_revision: i32,
    expected_revision: i32,
) -> Result<Document> {
    let mut connection = connect(database).await?;
    let transaction = connection
        .transaction_with_behavior(TransactionBehavior::Immediate)
        .await?;
    let current = read_active(&transaction, workspace_id, document_id).await?;
    require_current_revision(current.summary.revision, expected_revision)?;
    let source = read_revision(&transaction, document_id, source_revision).await?;
    let restored = append_revision(
        &transaction,
        &current.summary,
        &source.summary.title,
        &source.markdown,
        RevisionKind::Restore,
    )
    .await?;
    transaction.commit().await?;
    Ok(restored)
}

async fn require_document(
    connection: &Connection,
    workspace_id: &str,
    document_id: &str,
) -> Result<()> {
    if !exists(
        connection,
        "SELECT EXISTS(SELECT 1 FROM documents WHERE id = ?1 AND workspace_id = ?2)",
        params![document_id, workspace_id],
    )
    .await?
    {
        return Err(DocumentError::DocumentNotFound);
    }
    Ok(())
}

async fn read_revision(
    connection: &Connection,
    document_id: &str,
    revision: i32,
) -> Result<DocumentRevision> {
    let mut rows = connection
        .query(
            "SELECT revision, title, saved_at, markdown FROM document_revisions
             WHERE document_id = ?1 AND revision = ?2",
            params![document_id, revision],
        )
        .await?;
    let row = rows.next().await?.ok_or(DocumentError::RevisionNotFound)?;
    Ok(DocumentRevision {
        summary: RevisionSummary::from_row(&row)?,
        markdown: row.get(3)?,
    })
}
