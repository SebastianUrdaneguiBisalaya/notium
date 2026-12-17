//! Portable Markdown exports of notes and workspaces.
//!
//! An export is a new directory of `.md` files that mirrors the workspace's
//! folders, with an `attachments` directory holding copies of the attachments
//! the exported notes reference. Links between exported notes and attachment
//! references become relative paths. The export is written to a staging
//! directory and moved into place only once it is complete.

mod layout;
mod write;

use std::{
    collections::HashMap,
    path::{Path, PathBuf},
};

use serde::Serialize;
use specta::Type;
use turso::{Connection, params};

use notium_attachments::{AttachmentError, AttachmentStore};
use notium_db::{Database, connect};
use notium_links::{ExportTarget, Exporter, Snapshot, attachment_references};
use notium_workspaces::location_is_active;

use layout::{ATTACHMENTS_DIR, Layout, relative_path, split_extension};
use write::{Plan, write_plan};

/// The result of a completed export.
#[derive(Debug, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ExportSummary {
    /// Absolute path of the created export directory.
    pub directory: String,
    /// Number of exported notes.
    pub notes: u32,
    /// Number of copied attachments.
    pub attachments: u32,
}

/// A failure from an export operation.
#[derive(Debug, thiserror::Error, Serialize, Type)]
#[serde(tag = "code", content = "detail", rename_all = "camelCase")]
pub enum ExportError {
    /// The workspace is missing or unavailable.
    #[error("Workspace not found")]
    WorkspaceNotFound,
    /// The note is missing or unavailable.
    #[error("Document not found in the workspace")]
    DocumentNotFound,
    /// Something already exists at the destination path.
    #[error("Export destination already exists")]
    DestinationExists,
    /// The destination's parent directory is unavailable.
    #[error("Export destination is unavailable: {0}")]
    DestinationUnavailable(String),
    /// Files could not be written or copied.
    #[error("Export failed: {0}")]
    Storage(String),
    /// Turso could not complete the operation.
    #[error("Database operation failed: {0}")]
    Database(String),
}

impl From<turso::Error> for ExportError {
    fn from(error: turso::Error) -> Self {
        Self::Database(error.to_string())
    }
}

type Result<T> = std::result::Result<T, ExportError>;

/// Exports one active note and its referenced attachments into a new directory.
///
/// Links to other notes keep their original destinations.
///
/// # Errors
///
/// Returns an error if the note is unavailable, the destination exists or its
/// parent is unavailable, or reading or writing fails.
pub async fn export_document(
    database: &Database,
    store: &AttachmentStore,
    workspace_id: &str,
    document_id: &str,
    destination: &Path,
) -> Result<ExportSummary> {
    let source = read_source(database, workspace_id, Some(document_id)).await?;
    if source.notes.is_empty() {
        return Err(ExportError::DocumentNotFound);
    }
    export(database, store, workspace_id, source, destination).await
}

/// Exports a workspace's active notes and folders into a new directory.
///
/// # Errors
///
/// Returns an error if the workspace is unavailable, the destination exists or
/// its parent is unavailable, or reading or writing fails.
pub async fn export_workspace(
    database: &Database,
    store: &AttachmentStore,
    workspace_id: &str,
    destination: &Path,
) -> Result<ExportSummary> {
    let source = read_source(database, workspace_id, None).await?;
    export(database, store, workspace_id, source, destination).await
}

struct Folder {
    id: String,
    parent_id: Option<String>,
    name: String,
}

struct Note {
    id: String,
    folder_id: Option<String>,
    title: String,
    markdown: String,
}

struct Source {
    snapshot: Snapshot,
    folders: Vec<Folder>,
    notes: Vec<Note>,
}

/// Reads a consistent view of the notes to export, or of one note when given.
async fn read_source(
    database: &Database,
    workspace_id: &str,
    document_id: Option<&str>,
) -> Result<Source> {
    let mut connection = connect(database).await?;
    let transaction = connection.transaction().await?;
    if !location_is_active(&transaction, workspace_id, None).await? {
        return Err(match document_id {
            Some(_) => ExportError::DocumentNotFound,
            None => ExportError::WorkspaceNotFound,
        });
    }
    let snapshot = Snapshot::load(&transaction, workspace_id).await?;
    let folders = match document_id {
        Some(_) => Vec::new(),
        None => read_folders(&transaction, workspace_id).await?,
    };
    let notes = read_notes(&transaction, workspace_id, document_id).await?;
    transaction.commit().await?;
    Ok(Source {
        snapshot,
        folders,
        notes,
    })
}

async fn read_folders(connection: &Connection, workspace_id: &str) -> Result<Vec<Folder>> {
    let mut rows = connection
        .query(
            "SELECT id, parent_id, name FROM active_folders WHERE workspace_id = ?1
             ORDER BY name, id",
            [workspace_id],
        )
        .await?;
    let mut folders = Vec::new();
    while let Some(row) = rows.next().await? {
        folders.push(Folder {
            id: row.get(0)?,
            parent_id: row.get(1)?,
            name: row.get(2)?,
        });
    }
    Ok(folders)
}

async fn read_notes(
    connection: &Connection,
    workspace_id: &str,
    document_id: Option<&str>,
) -> Result<Vec<Note>> {
    let mut rows = connection
        .query(
            "SELECT d.id, d.folder_id, r.title, r.markdown FROM active_documents d
             JOIN document_revisions r ON r.document_id = d.id AND r.revision = d.current_revision
             WHERE d.workspace_id = ?1 AND (?2 IS NULL OR d.id = ?2)
             ORDER BY r.title, d.id",
            params![workspace_id, document_id],
        )
        .await?;
    let mut notes = Vec::new();
    while let Some(row) = rows.next().await? {
        notes.push(Note {
            id: row.get(0)?,
            folder_id: row.get(1)?,
            title: row.get(2)?,
            markdown: row.get(3)?,
        });
    }
    Ok(notes)
}

struct Placed {
    directory: Vec<String>,
    file: String,
}

async fn export(
    database: &Database,
    store: &AttachmentStore,
    workspace_id: &str,
    source: Source,
    destination: &Path,
) -> Result<ExportSummary> {
    let mut layout = Layout::new();
    let directories = place_folders(&mut layout, &source.folders);

    let mut placed = HashMap::new();
    for note in &source.notes {
        let directory = note
            .folder_id
            .as_ref()
            .and_then(|id| directories.get(id))
            .cloned()
            .unwrap_or_default();
        let file = layout.allocate(&directory, &note.title, ".md");
        placed.insert(note.id.as_str(), Placed { directory, file });
    }

    let mut attachments = HashMap::new();
    let mut copies = Vec::new();
    let attachment_dir = vec![ATTACHMENTS_DIR.to_owned()];
    for note in &source.notes {
        for id in attachment_references(&note.markdown) {
            if attachments.contains_key(&id) {
                continue;
            }
            let file = match notium_attachments::open(database, store, workspace_id, &id).await {
                Ok(file) => file,
                Err(AttachmentError::AttachmentNotFound | AttachmentError::Storage(_)) => continue,
                Err(error) => return Err(ExportError::Storage(error.to_string())),
            };
            let (stem, extension) = split_extension(&file.attachment.file_name);
            let name = layout.allocate(&attachment_dir, stem, extension);
            copies.push((name.clone(), PathBuf::from(file.path)));
            attachments.insert(id, name);
        }
    }

    let exporter = Exporter::new(&source.snapshot);
    let mut files = Vec::with_capacity(source.notes.len());
    for note in &source.notes {
        let Some(from) = placed.get(note.id.as_str()) else {
            continue;
        };
        let markdown = exporter.rewrite(&note.id, &note.markdown, |target| match target {
            ExportTarget::Note(id) => placed
                .get(id)
                .map(|to| relative_path(&from.directory, &to.directory, &to.file)),
            ExportTarget::Attachment(id) => attachments
                .get(id)
                .map(|name| relative_path(&from.directory, &attachment_dir, name)),
        });
        let mut path = from.directory.clone();
        path.push(from.file.clone());
        files.push((path, markdown));
    }

    let summary = ExportSummary {
        directory: destination.to_string_lossy().into_owned(),
        notes: u32::try_from(files.len()).unwrap_or(u32::MAX),
        attachments: u32::try_from(copies.len()).unwrap_or(u32::MAX),
    };
    let plan = Plan {
        directories: directories.into_values().collect(),
        files,
        attachments: copies,
    };
    let destination = destination.to_path_buf();
    tokio::task::spawn_blocking(move || write_plan(&destination, plan))
        .await
        .map_err(|error| ExportError::Storage(error.to_string()))??;
    Ok(summary)
}

/// Assigns each active folder a directory path, parents before children.
fn place_folders(layout: &mut Layout, folders: &[Folder]) -> HashMap<String, Vec<String>> {
    let mut children: HashMap<Option<&str>, Vec<&Folder>> = HashMap::new();
    for folder in folders {
        children
            .entry(folder.parent_id.as_deref())
            .or_default()
            .push(folder);
    }
    let mut directories = HashMap::new();
    let mut pending = vec![(None, Vec::new())];
    while let Some((parent, path)) = pending.pop() {
        for folder in children.get(&parent).into_iter().flatten() {
            let mut directory: Vec<String> = path.clone();
            directory.push(layout.allocate(&path, &folder.name, ""));
            pending.push((Some(folder.id.as_str()), directory.clone()));
            directories.insert(folder.id.clone(), directory);
        }
    }
    directories
}
