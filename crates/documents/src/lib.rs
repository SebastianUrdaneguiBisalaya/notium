//! Markdown documents and immutable title and content revisions.

pub mod history;

use serde::Serialize;
use specta::Type;
use turso::{Connection, Row, params, transaction::Transaction};
use uuid::Uuid;

use notium_db::{Database, connect};
use notium_search::{SearchItemKind, SearchPart};
use notium_workspaces::{LibraryView, location_is_active, workspace_exists};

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
    /// ISO 8601 UTC timestamp of the first revision.
    pub created_at: String,
    /// ISO 8601 UTC timestamp of the current revision.
    pub saved_at: String,
    /// ISO 8601 UTC timestamp of an explicit deletion, if any.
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
            created_at: row.get(5)?,
            saved_at: row.get(6)?,
            deleted_at: row.get(7)?,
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
    /// The file to import is not a UTF-8 Markdown file with a `.md` extension.
    #[error("Only UTF-8 Markdown files with a .md extension can be imported")]
    UnsupportedImport,
    /// The file to import cannot be read.
    #[error("Source file is unavailable: {0}")]
    SourceUnavailable(String),
    /// The note must be in the trash before it can be permanently deleted.
    #[error("Only items in the trash can be permanently deleted")]
    NotInTrash,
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
    transaction: &Transaction<'_>,
    workspace_id: &str,
    folder_id: Option<&str>,
    title: &str,
    markdown: &str,
) -> Result<Document> {
    let title = validate_title(title)?;
    require_active_location(transaction, workspace_id, folder_id).await?;

    let id = Uuid::new_v4().to_string();
    transaction
        .execute(
            "INSERT INTO documents (id, workspace_id, folder_id, current_revision)
             VALUES (?1, ?2, ?3, 1)",
            params![id.as_str(), workspace_id, folder_id],
        )
        .await?;
    insert_revision(transaction, &id, 1, title, markdown).await?;
    read_active(transaction, workspace_id, &id).await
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
            "SELECT d.id, d.workspace_id, d.folder_id, r.title, r.revision,
                 (SELECT c.saved_at FROM document_revisions c WHERE c.document_id = d.id ORDER BY c.revision LIMIT 1),
                 r.saved_at, d.deleted_at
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

/// Moves an active document within its workspace.
///
/// # Errors
///
/// Returns an error if the document or destination is unavailable or
/// storage fails.
pub async fn move_to(
    transaction: &Transaction<'_>,
    workspace_id: &str,
    document_id: &str,
    folder_id: Option<&str>,
) -> Result<()> {
    require_active_location(transaction, workspace_id, folder_id).await?;
    let changed = transaction
        .execute(
            "UPDATE documents SET folder_id = ?3 WHERE workspace_id = ?1 AND id = ?2
             AND EXISTS(SELECT 1 FROM active_documents WHERE workspace_id = ?1 AND id = ?2)",
            params![workspace_id, document_id, folder_id],
        )
        .await?;
    require_document_update(changed)?;
    Ok(())
}

/// Moves an active document to the trash and preserves its revision history.
///
/// # Errors
///
/// Returns an error if the document is missing or hidden by its location,
/// or storage fails.
pub async fn delete(
    transaction: &Transaction<'_>,
    workspace_id: &str,
    document_id: &str,
) -> Result<()> {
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
    Ok(())
}

/// Restores a document to its existing location without changing its revision.
///
/// # Errors
///
/// Returns an error if the document is missing, its location must be
/// restored first, or storage fails.
pub async fn restore(
    transaction: &Transaction<'_>,
    workspace_id: &str,
    document_id: &str,
) -> Result<()> {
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
    require_active_location(transaction, workspace_id, folder_id.as_deref()).await?;
    transaction
        .execute(
            "UPDATE documents SET deleted_at = NULL WHERE workspace_id = ?1 AND id = ?2",
            params![workspace_id, document_id],
        )
        .await?;
    Ok(())
}

/// Checks that a document is itself in the trash.
///
/// # Errors
///
/// Returns an error if the document is missing or not in the trash, or
/// storage fails.
pub async fn require_trashed(
    connection: &Connection,
    workspace_id: &str,
    document_id: &str,
) -> Result<()> {
    let mut rows = connection
        .query(
            "SELECT deleted_at IS NOT NULL FROM documents WHERE workspace_id = ?1 AND id = ?2",
            params![workspace_id, document_id],
        )
        .await?;
    let row = rows.next().await?.ok_or(DocumentError::DocumentNotFound)?;
    if row.get::<i64>(0)? == 0 {
        return Err(DocumentError::NotInTrash);
    }
    Ok(())
}

/// Lists every document in a workspace, or in one of its folders, in any state.
///
/// # Errors
///
/// Returns an error if storage fails.
pub async fn ids(
    connection: &Connection,
    workspace_id: &str,
    folder_id: Option<&str>,
) -> turso::Result<Vec<String>> {
    let mut rows = connection
        .query(
            "SELECT id FROM documents WHERE workspace_id = ?1 AND (?2 IS NULL OR folder_id = ?2)",
            params![workspace_id, folder_id],
        )
        .await?;
    let mut ids = Vec::new();
    while let Some(row) = rows.next().await? {
        ids.push(row.get::<String>(0)?);
    }
    Ok(ids)
}

/// Permanently deletes documents, all of their revisions, and their search entries.
///
/// The caller must remove link index entries that refer to these documents
/// first, in the same transaction.
///
/// # Errors
///
/// Returns an error if a document still has dependent rows or storage fails.
pub async fn purge(
    transaction: &Transaction<'_>,
    workspace_id: &str,
    document_ids: &[String],
) -> turso::Result<()> {
    notium_search::remove(transaction, SearchItemKind::Note, document_ids).await?;
    for document_id in document_ids {
        transaction
            .execute(
                "DELETE FROM document_revisions WHERE document_id = ?1
                 AND document_id IN (SELECT id FROM documents WHERE workspace_id = ?2)",
                params![document_id.as_str(), workspace_id],
            )
            .await?;
        transaction
            .execute(
                "DELETE FROM documents WHERE workspace_id = ?1 AND id = ?2",
                params![workspace_id, document_id.as_str()],
            )
            .await?;
    }
    Ok(())
}

/// Reads the current revision of an active document using an open connection.
///
/// # Errors
///
/// Returns an error if the document is unavailable or storage fails.
pub async fn read_active(
    connection: &Connection,
    workspace_id: &str,
    document_id: &str,
) -> Result<Document> {
    let mut rows = connection
        .query(
            "SELECT d.id, d.workspace_id, d.folder_id, r.title, r.revision,
                 (SELECT c.saved_at FROM document_revisions c WHERE c.document_id = d.id ORDER BY c.revision LIMIT 1),
                 r.saved_at, d.deleted_at, r.markdown
             FROM active_documents d
             JOIN document_revisions r ON r.document_id = d.id AND r.revision = d.current_revision
             WHERE d.workspace_id = ?1 AND d.id = ?2",
            params![workspace_id, document_id],
        )
        .await?;
    let row = rows.next().await?.ok_or(DocumentError::DocumentNotFound)?;
    Ok(Document {
        summary: DocumentSummary::from_row(&row)?,
        markdown: row.get(8)?,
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
    index(connection, document_id, title, markdown).await
}

async fn index(
    connection: &Connection,
    document_id: &str,
    title: &str,
    markdown: &str,
) -> turso::Result<()> {
    notium_search::replace(
        connection,
        SearchItemKind::Note,
        document_id,
        &[(SearchPart::Title, title), (SearchPart::Content, markdown)],
    )
    .await
}

/// Indexes the current revision of every document for search.
///
/// # Errors
///
/// Returns an error if storage fails.
pub async fn reindex(connection: &Connection) -> turso::Result<()> {
    let documents = {
        let mut rows = connection
            .query(
                "SELECT d.id, r.title, r.markdown FROM documents d
                 JOIN document_revisions r ON r.document_id = d.id AND r.revision = d.current_revision",
                (),
            )
            .await?;
        let mut documents = Vec::new();
        while let Some(row) = rows.next().await? {
            documents.push((
                row.get::<String>(0)?,
                row.get::<String>(1)?,
                row.get::<String>(2)?,
            ));
        }
        documents
    };
    for (id, title, markdown) in documents {
        index(connection, &id, &title, &markdown).await?;
    }
    Ok(())
}

/// Appends a snapshot and advances the document pointer within a write transaction.
///
/// The caller must read and validate the current revision in the same transaction.
///
/// # Errors
///
/// Returns an error if the revision limit is reached or storage fails.
pub async fn write_revision(
    transaction: &Transaction<'_>,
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

/// Checks that a caller's revision matches the current revision.
///
/// # Errors
///
/// Returns a conflict containing the current revision when the numbers differ.
pub fn require_current_revision(current: i32, expected: i32) -> Result<()> {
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

/// Trims a valid document title.
///
/// # Errors
///
/// Returns an error if the trimmed title is empty.
pub fn validate_title(title: &str) -> Result<&str> {
    let title = title.trim();
    if title.is_empty() {
        return Err(DocumentError::InvalidTitle);
    }
    Ok(title)
}
