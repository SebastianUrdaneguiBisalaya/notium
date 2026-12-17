//! Markdown documents and immutable title and content revisions.

pub mod history;
pub mod saving;

use serde::Serialize;
use specta::Type;
use turso::{Connection, Row, params, transaction::TransactionBehavior};
use uuid::Uuid;

use crate::{
    Database, connect, links,
    workspaces::{LibraryView, location_is_active, workspace_exists},
};

/// The current metadata for a document in the library or trash.
#[derive(Clone, Debug, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct DocumentSummary {
    /// Stable document identifier.
    pub id: String,
    /// The workspace that owns the document.
    pub workspace_id: String,
    /// The containing folder, or no folder at the workspace root.
    pub folder_id: Option<String>,
    /// Title recorded in the current revision.
    pub title: String,
    /// The current revision number, starting at one.
    pub revision: i32,
    /// UTC timestamp of the current revision.
    pub saved_at: String,
    /// UTC timestamp of an explicit deletion, if any.
    pub deleted_at: Option<String>,
}

impl DocumentSummary {
    fn from_row(row: &Row) -> turso::Result<Self> {
        Ok(Self {
            id: row.get(0)?,
            workspace_id: row.get(1)?,
            folder_id: row.get(2)?,
            title: row.get(3)?,
            revision: row.get(4)?,
            saved_at: row.get(5)?,
            deleted_at: row.get(6)?,
        })
    }
}

/// The current document metadata and full Markdown content.
#[derive(Clone, Debug, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct Document {
    /// Metadata for the current revision and location.
    pub summary: DocumentSummary,
    /// Exact Markdown stored in the current revision.
    pub markdown: String,
}

/// A failure from a document operation.
#[derive(Clone, Debug, thiserror::Error, Serialize, Type)]
#[serde(tag = "code", content = "detail", rename_all = "camelCase")]
pub enum DocumentError {
    /// The title is empty after trimming.
    #[error("Title must not be empty")]
    InvalidTitle,
    /// The requested workspace does not exist.
    #[error("Workspace not found")]
    WorkspaceNotFound,
    /// The document is missing or unavailable for the operation.
    #[error("Document not found in the workspace")]
    DocumentNotFound,
    /// The requested revision does not belong to the document.
    #[error("Document revision not found")]
    RevisionNotFound,
    /// The workspace root or target folder is unavailable.
    #[error("Document location is not active in the workspace")]
    LocationUnavailable,
    /// The document was revised since the caller loaded it.
    #[error("Document has changed. The current revision is {0}")]
    RevisionConflict(i32),
    /// The revision number can no longer be incremented.
    #[error("Document revision limit reached")]
    RevisionLimitReached,
    /// A queued save ended before it could report a result.
    #[error("Queued document save was interrupted")]
    SaveInterrupted,
    /// Turso could not complete the operation.
    #[error("Database operation failed: {0}")]
    Database(String),
}

impl From<turso::Error> for DocumentError {
    fn from(error: turso::Error) -> Self {
        Self::Database(error.to_string())
    }
}

type Result<T> = std::result::Result<T, DocumentError>;

/// Creates a document and records its initial title and Markdown revision.
///
/// # Errors
///
/// Returns an error if the title is blank, the location is unavailable,
/// or storage fails.
pub async fn create(
    database: &Database,
    workspace_id: &str,
    folder_id: Option<&str>,
    title: &str,
    markdown: &str,
) -> Result<Document> {
    let title = validate_title(title)?;
    let mut connection = connect(database).await?;
    let transaction = connection
        .transaction_with_behavior(TransactionBehavior::Immediate)
        .await?;
    require_active_location(&transaction, workspace_id, folder_id).await?;

    let id = Uuid::new_v4().to_string();
    transaction
        .execute(
            "INSERT INTO documents (id, workspace_id, folder_id, current_revision)
             VALUES (?1, ?2, ?3, 1)",
            params![id.as_str(), workspace_id, folder_id],
        )
        .await?;
    insert_revision(&transaction, &id, 1, title, markdown).await?;
    links::rebuild(&transaction, workspace_id).await?;
    let document = read_active(&transaction, workspace_id, &id).await?;
    transaction.commit().await?;
    Ok(document)
}

/// Lists document metadata in the active workspace or its explicit trash.
///
/// # Errors
///
/// Returns an error if the workspace does not exist or storage fails.
pub async fn list(
    database: &Database,
    workspace_id: &str,
    view: LibraryView,
) -> Result<Vec<DocumentSummary>> {
    let connection = connect(database).await?;
    if !workspace_exists(&connection, workspace_id).await? {
        return Err(DocumentError::WorkspaceNotFound);
    }
    let mut rows = connection
        .query(
            "SELECT d.id, d.workspace_id, d.folder_id, r.title, r.revision, r.saved_at, d.deleted_at
             FROM documents d
             JOIN document_revisions r ON r.document_id = d.id AND r.revision = d.current_revision
             WHERE d.workspace_id = ?1 AND (
                 (?2 AND d.deleted_at IS NOT NULL) OR
                 (NOT ?2 AND d.id IN (SELECT id FROM active_documents WHERE workspace_id = ?1))
             )
             ORDER BY r.title, d.id",
            params![workspace_id, matches!(view, LibraryView::Trash)],
        )
        .await?;
    let mut documents = Vec::new();
    while let Some(row) = rows.next().await? {
        documents.push(DocumentSummary::from_row(&row)?);
    }
    Ok(documents)
}

/// Reads an active document's current title and Markdown.
///
/// # Errors
///
/// Returns an error if the document is unavailable in the workspace or
/// storage fails.
pub async fn get(database: &Database, workspace_id: &str, document_id: &str) -> Result<Document> {
    read_active(&connect(database).await?, workspace_id, document_id).await
}

/// Saves a document if the caller's revision is still current.
///
/// An unchanged title and Markdown return the current revision.
///
/// # Errors
///
/// Returns an error if the revision is stale, the title is blank, the document
/// is unavailable, the revision limit is reached, or storage fails.
pub async fn save(
    database: &Database,
    workspace_id: &str,
    document_id: &str,
    expected_revision: i32,
    title: &str,
    markdown: &str,
) -> Result<Document> {
    let title = validate_title(title)?;
    let mut connection = connect(database).await?;
    let transaction = connection
        .transaction_with_behavior(TransactionBehavior::Immediate)
        .await?;
    let current = read_active(&transaction, workspace_id, document_id).await?;
    require_current_revision(current.summary.revision, expected_revision)?;
    if current.summary.title == title && current.markdown == markdown {
        transaction.commit().await?;
        return Ok(current);
    }
    let document = append_revision(
        &transaction,
        &current.summary,
        title,
        markdown,
        RevisionKind::Edit,
    )
    .await?;
    transaction.commit().await?;
    Ok(document)
}

/// Moves an active document and records revisions for rewritten links.
///
/// # Errors
///
/// Returns an error if the document or destination is unavailable or
/// storage fails.
pub async fn move_to(
    database: &Database,
    workspace_id: &str,
    document_id: &str,
    folder_id: Option<&str>,
) -> Result<()> {
    let mut connection = connect(database).await?;
    let transaction = connection
        .transaction_with_behavior(TransactionBehavior::Immediate)
        .await?;
    require_active_location(&transaction, workspace_id, folder_id).await?;
    let before = links::Snapshot::load(&transaction, workspace_id).await?;
    let changed = transaction
        .execute(
            "UPDATE documents SET folder_id = ?3 WHERE workspace_id = ?1 AND id = ?2
             AND EXISTS(SELECT 1 FROM active_documents WHERE workspace_id = ?1 AND id = ?2)",
            params![workspace_id, document_id, folder_id],
        )
        .await?;
    require_document_update(changed)?;
    links::reconcile_locations(&transaction, workspace_id, &before).await?;
    transaction.commit().await?;
    Ok(())
}

/// Moves an active document to the trash and preserves its revision history.
///
/// # Errors
///
/// Returns an error if the document is missing or hidden by its location,
/// or storage fails.
pub async fn delete(database: &Database, workspace_id: &str, document_id: &str) -> Result<()> {
    let mut connection = connect(database).await?;
    let transaction = connection
        .transaction_with_behavior(TransactionBehavior::Immediate)
        .await?;
    let changed = transaction
        .execute(
            "UPDATE documents SET deleted_at = COALESCE(deleted_at, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
             WHERE workspace_id = ?1 AND id = ?2 AND (
                 deleted_at IS NOT NULL OR
                 EXISTS(SELECT 1 FROM active_documents WHERE workspace_id = ?1 AND id = ?2)
             )",
            params![workspace_id, document_id],
        )
        .await?;
    require_document_update(changed)?;
    links::rebuild(&transaction, workspace_id).await?;
    transaction.commit().await?;
    Ok(())
}

/// Restores a document to its existing location without changing its revision.
///
/// # Errors
///
/// Returns an error if the document is missing, its location must be
/// restored first, or storage fails.
pub async fn restore(database: &Database, workspace_id: &str, document_id: &str) -> Result<()> {
    let mut connection = connect(database).await?;
    let transaction = connection
        .transaction_with_behavior(TransactionBehavior::Immediate)
        .await?;
    let folder_id = {
        let mut rows = transaction
            .query(
                "SELECT folder_id FROM documents WHERE workspace_id = ?1 AND id = ?2",
                params![workspace_id, document_id],
            )
            .await?;
        rows.next()
            .await?
            .ok_or(DocumentError::DocumentNotFound)?
            .get::<Option<String>>(0)?
    };
    require_active_location(&transaction, workspace_id, folder_id.as_deref()).await?;
    transaction
        .execute(
            "UPDATE documents SET deleted_at = NULL WHERE workspace_id = ?1 AND id = ?2",
            params![workspace_id, document_id],
        )
        .await?;
    links::rebuild(&transaction, workspace_id).await?;
    transaction.commit().await?;
    Ok(())
}

async fn read_active(
    connection: &Connection,
    workspace_id: &str,
    document_id: &str,
) -> Result<Document> {
    let mut rows = connection
        .query(
            "SELECT d.id, d.workspace_id, d.folder_id, r.title, r.revision, r.saved_at, d.deleted_at, r.markdown
             FROM active_documents d
             JOIN document_revisions r ON r.document_id = d.id AND r.revision = d.current_revision
             WHERE d.workspace_id = ?1 AND d.id = ?2",
            params![workspace_id, document_id],
        )
        .await?;
    let row = rows.next().await?.ok_or(DocumentError::DocumentNotFound)?;
    Ok(Document {
        summary: DocumentSummary::from_row(&row)?,
        markdown: row.get(7)?,
    })
}

async fn insert_revision(
    connection: &Connection,
    document_id: &str,
    revision: i32,
    title: &str,
    markdown: &str,
) -> turso::Result<()> {
    connection
        .execute(
            "INSERT INTO document_revisions (document_id, revision, title, markdown)
             VALUES (?1, ?2, ?3, ?4)",
            params![document_id, revision, title, markdown],
        )
        .await?;
    Ok(())
}

enum RevisionKind {
    Edit,
    Restore,
}

async fn append_revision(
    transaction: &turso::transaction::Transaction<'_>,
    current: &DocumentSummary,
    title: &str,
    markdown: &str,
    kind: RevisionKind,
) -> Result<Document> {
    let title_changed = current.title != title;
    let rewritten = if title_changed {
        links::rewrite_title(
            transaction,
            &current.workspace_id,
            &current.id,
            title,
            matches!(kind, RevisionKind::Edit).then_some(markdown),
        )
        .await?
    } else {
        None
    };
    let markdown = rewritten.as_deref().unwrap_or(markdown);
    write_revision(transaction, &current.id, current.revision, title, markdown).await?;
    if title_changed {
        links::rebuild(transaction, &current.workspace_id).await?;
    } else {
        links::refresh_source(transaction, &current.workspace_id, &current.id, markdown).await?;
    }
    read_active(transaction, &current.workspace_id, &current.id).await
}

pub(crate) async fn write_revision(
    transaction: &turso::transaction::Transaction<'_>,
    document_id: &str,
    current_revision: i32,
    title: &str,
    markdown: &str,
) -> Result<()> {
    let revision = current_revision
        .checked_add(1)
        .ok_or(DocumentError::RevisionLimitReached)?;
    transaction
        .execute(
            "UPDATE documents SET current_revision = ?2 WHERE id = ?1",
            params![document_id, revision],
        )
        .await?;
    insert_revision(transaction, document_id, revision, title, markdown).await?;
    Ok(())
}

fn require_current_revision(current: i32, expected: i32) -> Result<()> {
    if current != expected {
        return Err(DocumentError::RevisionConflict(current));
    }
    Ok(())
}

async fn require_active_location(
    connection: &Connection,
    workspace_id: &str,
    folder_id: Option<&str>,
) -> Result<()> {
    if !location_is_active(connection, workspace_id, folder_id).await? {
        return Err(DocumentError::LocationUnavailable);
    }
    Ok(())
}

fn require_document_update(changed: u64) -> Result<()> {
    if changed == 0 {
        return Err(DocumentError::DocumentNotFound);
    }
    Ok(())
}

fn validate_title(title: &str) -> Result<&str> {
    let title = title.trim();
    if title.is_empty() {
        return Err(DocumentError::InvalidTitle);
    }
    Ok(title)
}
