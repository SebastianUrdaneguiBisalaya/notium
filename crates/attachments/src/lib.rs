//! Local attachment files and their recoverable metadata.
//!
//! Attachment bytes live in the application data directory and are named by
//! attachment identifier. Turso records their metadata, which is what makes an
//! attachment visible: bytes are moved into place only after a complete copy,
//! and files without metadata are removed by [`recover`].

mod store;

use std::{collections::HashSet, fs::File, io::Read, path::Path};

use serde::Serialize;
use specta::Type;
use turso::{
    Connection, Row, params,
    transaction::{Transaction, TransactionBehavior},
};
use uuid::Uuid;

use notium_db::{Database, connect, exists};
use notium_workspaces::{LibraryView, location_is_active, workspace_exists};

pub use store::AttachmentStore;
use store::StagedFile;

/// The Markdown destination prefix that references an attachment by identifier.
pub const REFERENCE_PREFIX: &str = "notium:attachment/";

/// Metadata for a stored attachment.
#[derive(Clone, Debug, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct Attachment {
    /// Stable attachment identifier.
    pub id: String,
    /// The workspace that owns the attachment.
    pub workspace_id: String,
    /// Original file name of the attached file.
    pub file_name: String,
    /// Size of the stored bytes.
    // Serialized as a JSON number; Specta maps `u32` to a non-null TypeScript `number`.
    #[specta(type = u32)]
    pub size_bytes: u64,
    /// UTC timestamp when the attachment was stored.
    pub created_at: String,
    /// UTC timestamp of an explicit deletion, if any.
    pub deleted_at: Option<String>,
}

impl Attachment {
    fn from_row(row: &Row) -> turso::Result<Self> {
        Ok(Self {
            id: row.get(0)?,
            workspace_id: row.get(1)?,
            file_name: row.get(2)?,
            size_bytes: u64::try_from(row.get::<i64>(3)?).unwrap_or_default(),
            created_at: row.get(4)?,
            deleted_at: row.get(5)?,
        })
    }
}

/// Attachment metadata with the location of its local bytes.
#[derive(Clone, Debug, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct AttachmentFile {
    /// Metadata of the attachment.
    pub attachment: Attachment,
    /// Absolute path of the stored bytes.
    pub path: String,
}

/// A failure from an attachment operation.
#[derive(Clone, Debug, thiserror::Error, Serialize, Type)]
#[serde(tag = "code", content = "detail", rename_all = "camelCase")]
pub enum AttachmentError {
    /// The workspace is missing or unavailable for the operation.
    #[error("Workspace not found")]
    WorkspaceNotFound,
    /// The attachment is missing or unavailable for the operation.
    #[error("Attachment not found in the workspace")]
    AttachmentNotFound,
    /// The attachment must be in the trash before it can be permanently deleted.
    #[error("Only items in the trash can be permanently deleted")]
    NotInTrash,
    /// A revision of a remaining note or canvas still references the attachment.
    #[error("Attachment is referenced by a note or canvas revision")]
    InUse,
    /// The source is not a readable file.
    #[error("Source file is unavailable: {0}")]
    SourceUnavailable(String),
    /// The attachment bytes could not be written or read locally.
    #[error("Attachment storage failed: {0}")]
    Storage(String),
    /// Turso could not complete the operation.
    #[error("Database operation failed: {0}")]
    Database(String),
}

impl From<turso::Error> for AttachmentError {
    fn from(error: turso::Error) -> Self {
        Self::Database(error.to_string())
    }
}

type Result<T> = std::result::Result<T, AttachmentError>;

const COLUMNS: &str = "a.id, a.workspace_id, a.file_name, a.size_bytes, a.created_at, a.deleted_at";

/// Returns the Markdown destination that references an attachment.
pub fn reference(attachment_id: &str) -> String {
    format!("{REFERENCE_PREFIX}{attachment_id}")
}

/// Matches when a revision of a note or canvas in workspace `?1` references
/// the attachment. `?2` is the note reference, and `?3` and `?4` are the
/// attachment node and group background keys in stored canvas JSON.
const REFERENCED_BY_REVISION: &str = "EXISTS(
         SELECT 1 FROM document_revisions r JOIN documents d ON d.id = r.document_id
         WHERE d.workspace_id = ?1 AND instr(r.markdown, ?2) > 0
     ) OR EXISTS(
         SELECT 1 FROM canvas_revisions r JOIN canvases c ON c.id = r.canvas_id
         WHERE c.workspace_id = ?1 AND (instr(r.content, ?3) > 0 OR instr(r.content, ?4) > 0)
     )";

/// The values for the `?2` to `?4` parameters of [`REFERENCED_BY_REVISION`].
fn revision_patterns(attachment_id: &str) -> [String; 3] {
    [
        reference(attachment_id),
        format!(r#""attachmentId":"{attachment_id}""#),
        format!(r#""background":"{attachment_id}""#),
    ]
}

/// Copies a local file into the attachment store and records its metadata.
///
/// The attachment becomes visible only after its bytes are complete and its
/// metadata is committed. A failed copy or metadata write leaves no attachment.
///
/// # Errors
///
/// Returns an error if the source is not a readable file, the workspace is
/// unavailable, or storage fails.
pub async fn attach(
    database: &Database,
    store: &AttachmentStore,
    workspace_id: &str,
    source_path: &Path,
) -> Result<Attachment> {
    let pending = stage(store, source_path).await?;
    attach_pending(database, store, workspace_id, pending).await
}

/// Stores content that has no source file, such as a pasted or dropped file.
///
/// Only the last component of `file_name` is kept.
///
/// # Errors
///
/// Returns an error if the name is not a file name, the workspace is
/// unavailable, or storage fails.
pub async fn attach_reader(
    database: &Database,
    store: &AttachmentStore,
    workspace_id: &str,
    file_name: &str,
    source: impl Read + Send + 'static,
) -> Result<Attachment> {
    let file_name = Path::new(file_name)
        .file_name()
        .and_then(|name| name.to_str())
        .ok_or_else(|| AttachmentError::SourceUnavailable("Invalid file name".to_owned()))?;
    let pending = stage_reader(store, file_name, source).await?;
    attach_pending(database, store, workspace_id, pending).await
}

async fn attach_pending(
    database: &Database,
    store: &AttachmentStore,
    workspace_id: &str,
    pending: PendingAttachment,
) -> Result<Attachment> {
    let mut connection = connect(database).await?;
    let transaction = connection
        .transaction_with_behavior(TransactionBehavior::Immediate)
        .await?;
    let attachment = record(&transaction, workspace_id, &pending).await?;
    let id = pending.id.clone();
    store_files(store, vec![pending])?;
    if let Err(error) = transaction.commit().await {
        // Without metadata the moved file is invisible; remove it now rather than at recovery.
        remove_files(store, &[id]);
        return Err(error.into());
    }
    Ok(attachment)
}

/// Attachment bytes copied into the store and waiting for their metadata.
///
/// The staged copy is removed when the value is dropped without being stored.
pub struct PendingAttachment {
    id: String,
    file_name: String,
    size: i64,
    staged: StagedFile,
}

impl PendingAttachment {
    /// The identifier the attachment will have once recorded.
    pub fn id(&self) -> &str {
        &self.id
    }
}

/// Copies a local file into the attachment store's staging area, for
/// [`record`] and [`store_files`] to make visible within a larger transaction.
///
/// # Errors
///
/// Returns an error if the source is not a readable file or storage fails.
pub async fn stage(store: &AttachmentStore, source_path: &Path) -> Result<PendingAttachment> {
    let unavailable = |error: std::io::Error| AttachmentError::SourceUnavailable(error.to_string());
    let file_name = source_path
        .file_name()
        .map(|name| name.to_string_lossy().into_owned())
        .ok_or_else(|| AttachmentError::SourceUnavailable("Path has no file name".to_owned()))?;
    let source = File::open(source_path).map_err(unavailable)?;
    if !source.metadata().map_err(unavailable)?.is_file() {
        return Err(AttachmentError::SourceUnavailable(
            "Path is not a file".to_owned(),
        ));
    }
    stage_reader(store, &file_name, source).await
}

async fn stage_reader(
    store: &AttachmentStore,
    file_name: &str,
    mut source: impl Read + Send + 'static,
) -> Result<PendingAttachment> {
    let staging = store.clone();
    let staged = tokio::task::spawn_blocking(move || staging.stage(&mut source))
        .await
        .map_err(|error| AttachmentError::Storage(error.to_string()))?
        .map_err(|error| AttachmentError::Storage(error.to_string()))?;
    let size = i64::try_from(staged.size)
        .map_err(|_| AttachmentError::Storage("File is too large".to_owned()))?;
    Ok(PendingAttachment {
        id: Uuid::new_v4().to_string(),
        file_name: file_name.to_owned(),
        size,
        staged,
    })
}

/// Records the metadata of a staged attachment within the caller's transaction.
///
/// # Errors
///
/// Returns an error if the workspace is unavailable or storage fails.
pub async fn record(
    transaction: &Transaction<'_>,
    workspace_id: &str,
    pending: &PendingAttachment,
) -> Result<Attachment> {
    if !location_is_active(transaction, workspace_id, None).await? {
        return Err(AttachmentError::WorkspaceNotFound);
    }
    transaction
        .execute(
            "INSERT INTO attachments (id, workspace_id, file_name, size_bytes)
             VALUES (?1, ?2, ?3, ?4)",
            params![
                pending.id.as_str(),
                workspace_id,
                pending.file_name.as_str(),
                pending.size
            ],
        )
        .await?;
    read(transaction, workspace_id, &pending.id).await
}

/// Moves recorded attachments into the store, just before the transaction
/// that records them commits.
///
/// If that commit fails, remove the files with [`remove_files`]; [`recover`]
/// removes any that remain at the next startup.
///
/// # Errors
///
/// Returns an error if a file cannot be moved.
pub fn store_files(store: &AttachmentStore, pending: Vec<PendingAttachment>) -> Result<()> {
    for pending in pending {
        let path = store.file_path(&pending.id);
        pending
            .staged
            .commit(&path)
            .map_err(|error| AttachmentError::Storage(error.to_string()))?;
    }
    Ok(())
}

/// Lists attachments in the active workspace or its explicit trash.
///
/// # Errors
///
/// Returns an error if the workspace does not exist or storage fails.
pub async fn list(
    database: &Database,
    workspace_id: &str,
    view: LibraryView,
) -> Result<Vec<Attachment>> {
    let connection = connect(database).await?;
    if !workspace_exists(&connection, workspace_id).await? {
        return Err(AttachmentError::WorkspaceNotFound);
    }
    let mut rows = connection
        .query(
            &format!(
                "SELECT {COLUMNS} FROM attachments a JOIN workspaces w ON w.id = a.workspace_id
                 WHERE a.workspace_id = ?1 AND (
                     (?2 AND a.deleted_at IS NOT NULL) OR
                     (NOT ?2 AND a.deleted_at IS NULL AND w.deleted_at IS NULL)
                 )
                 ORDER BY a.file_name, a.id"
            ),
            params![workspace_id, matches!(view, LibraryView::Trash)],
        )
        .await?;
    let mut attachments = Vec::new();
    while let Some(row) = rows.next().await? {
        attachments.push(Attachment::from_row(&row)?);
    }
    Ok(attachments)
}

/// Locates an attachment's bytes for reading.
///
/// Active attachments are available, and so is any attachment referenced by a
/// revision of a note or canvas in the workspace, even after it is deleted.
///
/// # Errors
///
/// Returns an error if the attachment is unavailable, its bytes are missing,
/// or storage fails.
pub async fn open(
    database: &Database,
    store: &AttachmentStore,
    workspace_id: &str,
    attachment_id: &str,
) -> Result<AttachmentFile> {
    let connection = connect(database).await?;
    let mut rows = connection
        .query(
            &format!(
                "SELECT {COLUMNS} FROM attachments a JOIN workspaces w ON w.id = a.workspace_id
                 WHERE a.workspace_id = ?1 AND a.id = ?5 AND (
                     (a.deleted_at IS NULL AND w.deleted_at IS NULL) OR {REFERENCED_BY_REVISION}
                 )"
            ),
            {
                let [note, node, background] = revision_patterns(attachment_id);
                params![workspace_id, note, node, background, attachment_id]
            },
        )
        .await?;
    let row = rows
        .next()
        .await?
        .ok_or(AttachmentError::AttachmentNotFound)?;
    let attachment = Attachment::from_row(&row)?;
    let path = store.file_path(&attachment.id);
    if !path.is_file() {
        return Err(AttachmentError::Storage(
            "Attachment file is missing".to_owned(),
        ));
    }
    Ok(AttachmentFile {
        attachment,
        path: path.to_string_lossy().into_owned(),
    })
}

/// Moves an attachment to the trash and keeps its bytes.
///
/// # Errors
///
/// Returns an error if the attachment is missing or storage fails.
pub async fn delete(database: &Database, workspace_id: &str, attachment_id: &str) -> Result<()> {
    let changed = connect(database)
        .await?
        .execute(
            "UPDATE attachments
             SET deleted_at = COALESCE(deleted_at, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
             WHERE workspace_id = ?1 AND id = ?2",
            params![workspace_id, attachment_id],
        )
        .await?;
    require_update(changed)
}

/// Restores an attachment from the trash.
///
/// # Errors
///
/// Returns an error if the attachment is missing or storage fails.
pub async fn restore(database: &Database, workspace_id: &str, attachment_id: &str) -> Result<()> {
    let changed = connect(database)
        .await?
        .execute(
            "UPDATE attachments SET deleted_at = NULL WHERE workspace_id = ?1 AND id = ?2",
            params![workspace_id, attachment_id],
        )
        .await?;
    require_update(changed)
}

/// Permanently deletes a trashed attachment's metadata.
///
/// Remove its file with [`remove_files`] after the transaction commits.
///
/// # Errors
///
/// Returns an error if the attachment is missing, not in the trash, or
/// referenced by a revision of a remaining note or canvas, or storage fails.
pub async fn purge(
    transaction: &Transaction<'_>,
    workspace_id: &str,
    attachment_id: &str,
) -> Result<()> {
    let attachment = read(transaction, workspace_id, attachment_id).await?;
    if attachment.deleted_at.is_none() {
        return Err(AttachmentError::NotInTrash);
    }
    let [note, node, background] = revision_patterns(attachment_id);
    if exists(
        transaction,
        &format!("SELECT {REFERENCED_BY_REVISION}"),
        params![workspace_id, note, node, background],
    )
    .await?
    {
        return Err(AttachmentError::InUse);
    }
    transaction
        .execute(
            "DELETE FROM attachments WHERE workspace_id = ?1 AND id = ?2",
            params![workspace_id, attachment_id],
        )
        .await?;
    Ok(())
}

/// Permanently deletes the metadata of every attachment in a workspace.
///
/// Returns their identifiers so their files can be removed with
/// [`remove_files`] after the transaction commits.
///
/// # Errors
///
/// Returns an error if storage fails.
pub async fn purge_workspace(
    transaction: &Transaction<'_>,
    workspace_id: &str,
) -> turso::Result<Vec<String>> {
    let mut ids = Vec::new();
    {
        let mut rows = transaction
            .query(
                "SELECT id FROM attachments WHERE workspace_id = ?1",
                [workspace_id],
            )
            .await?;
        while let Some(row) = rows.next().await? {
            ids.push(row.get::<String>(0)?);
        }
    }
    transaction
        .execute(
            "DELETE FROM attachments WHERE workspace_id = ?1",
            [workspace_id],
        )
        .await?;
    Ok(ids)
}

/// Removes the stored files of permanently deleted attachments.
///
/// Files that cannot be removed have no metadata and are removed by
/// [`recover`] at the next startup.
pub fn remove_files(store: &AttachmentStore, attachment_ids: &[String]) {
    for attachment_id in attachment_ids {
        let _ = std::fs::remove_file(store.file_path(attachment_id));
    }
}

/// Removes interrupted copies and stored files that have no metadata.
///
/// Run this before any attachment is stored, such as at startup. Files with
/// metadata, including deleted attachments, are kept.
///
/// # Errors
///
/// Returns an error if the metadata cannot be read or a file cannot be removed.
pub async fn recover(database: &Database, store: &AttachmentStore) -> Result<()> {
    let connection = connect(database).await?;
    let mut rows = connection.query("SELECT id FROM attachments", ()).await?;
    let mut tracked = HashSet::new();
    while let Some(row) = rows.next().await? {
        tracked.insert(row.get::<String>(0)?);
    }
    store
        .remove_untracked(&tracked)
        .map_err(|error| AttachmentError::Storage(error.to_string()))
}

async fn read(
    connection: &Connection,
    workspace_id: &str,
    attachment_id: &str,
) -> Result<Attachment> {
    let mut rows = connection
        .query(
            &format!("SELECT {COLUMNS} FROM attachments a WHERE a.workspace_id = ?1 AND a.id = ?2"),
            params![workspace_id, attachment_id],
        )
        .await?;
    let row = rows
        .next()
        .await?
        .ok_or(AttachmentError::AttachmentNotFound)?;
    Ok(Attachment::from_row(&row)?)
}

fn require_update(changed: u64) -> Result<()> {
    if changed == 0 {
        return Err(AttachmentError::AttachmentNotFound);
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use std::{error::Error, fs, io};

    use super::*;

    async fn no_backfill(
        _version: i64,
        _transaction: &turso::transaction::Transaction<'_>,
    ) -> turso::Result<()> {
        Ok(())
    }

    struct FailingReader {
        remaining: usize,
    }

    impl Read for FailingReader {
        fn read(&mut self, buffer: &mut [u8]) -> io::Result<usize> {
            if self.remaining == 0 {
                return Err(io::Error::other("source disconnected"));
            }
            let count = buffer.len().min(self.remaining);
            buffer[..count].fill(b'x');
            self.remaining -= count;
            Ok(count)
        }
    }

    #[test]
    fn interrupted_copy_leaves_no_attachment() -> std::result::Result<(), Box<dyn Error>> {
        let directory = tempfile::tempdir()?;
        tokio::runtime::Builder::new_current_thread()
            .build()?
            .block_on(async {
                let database = notium_db::initialize(directory.path(), no_backfill).await?;
                let store = AttachmentStore::new(directory.path())?;
                let workspace = notium_workspaces::create(&database, "Research").await?;
                let source = FailingReader {
                    remaining: 64 * 1024,
                };
                assert!(matches!(
                    attach_reader(&database, &store, &workspace.id, "large.bin", source).await,
                    Err(AttachmentError::Storage(_))
                ));
                assert!(
                    list(&database, &workspace.id, LibraryView::Active)
                        .await?
                        .is_empty()
                );
                let root = directory.path().join("attachments");
                assert_eq!(fs::read_dir(root.join(".staging"))?.count(), 0);
                assert_eq!(fs::read_dir(root)?.count(), 1);
                Ok(())
            })
    }
}
