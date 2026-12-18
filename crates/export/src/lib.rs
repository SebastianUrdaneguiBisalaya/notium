//! Portable exports of notes, canvases, and workspaces.
//!
//! An export is a new directory, created inside a chosen parent directory and
//! named after the workspace, note, or canvas, of `.md` notes and JSON Canvas
//! `.canvas` files that mirrors the workspace's folders, with an `attachments`
//! directory holding copies of the attachments the exported items reference.
//! Links between exported notes and attachment references become relative
//! paths, and links that only work in Notium become plain text. Canvas nodes
//! that show notes, attachments, or canvases become file nodes with paths
//! relative to the export directory. The export is written to a staging
//! directory and moved into place only once it is complete, without replacing
//! existing files. [`PathIndex`] finds items by the paths an export gives
//! them, so imported files can refer to them again.

mod layout;
mod paths;
mod write;

use std::{
    collections::{BTreeSet, HashMap, HashSet},
    path::{Path, PathBuf},
};

use serde::Serialize;
use specta::Type;
use turso::{Connection, params};

use notium_attachments::{AttachmentError, AttachmentStore};
use notium_canvases::{
    CanvasContent,
    content::NodeContent,
    json_canvas::JsonCanvas,
    references::{CanvasTarget, targets},
};
use notium_db::{Database, connect};
use notium_links::{ExportTarget, Exporter, Snapshot, attachment_references};
use notium_workspaces::location_is_active;

pub use layout::ATTACHMENTS_DIR;
use layout::{Layout, portable_name, relative_path, split_extension};
pub use paths::{PathIndex, workspace_paths};
use write::{Plan, write_plan};

/// The result of a completed export.
#[derive(Debug, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ExportSummary {
    /// Absolute path of the created export directory.
    pub directory: String,
    /// Number of exported notes.
    pub notes: u32,
    /// Number of exported canvases.
    pub canvases: u32,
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
    /// The canvas is missing or unavailable.
    #[error("Canvas not found in the workspace")]
    CanvasNotFound,
    /// The parent directory is unavailable.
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

/// Exports one active note and its referenced attachments into a new
/// directory named after the note inside `parent_directory`.
///
/// Links to other notes keep their destinations, except links that only work
/// in Notium, which become plain text.
///
/// # Errors
///
/// Returns an error if the note or parent directory is unavailable, or reading
/// or writing fails.
pub async fn export_document(
    database: &Database,
    store: &AttachmentStore,
    workspace_id: &str,
    document_id: &str,
    parent_directory: &Path,
) -> Result<ExportSummary> {
    let source = read_source(database, workspace_id, Scope::Document(document_id)).await?;
    let Some(note) = source.notes.first() else {
        return Err(ExportError::DocumentNotFound);
    };
    let name = note.title.clone();
    export(
        database,
        store,
        workspace_id,
        source,
        parent_directory,
        &name,
    )
    .await
}

/// Exports one active canvas into a new directory named after the canvas
/// inside `parent_directory`, with the notes, attachments, and canvases it
/// references and, in turn, those that the exported canvases reference.
///
/// Every exported note and canvas is placed at the top of the export
/// directory.
///
/// # Errors
///
/// Returns an error if the canvas or parent directory is unavailable, or
/// reading or writing fails.
pub async fn export_canvas(
    database: &Database,
    store: &AttachmentStore,
    workspace_id: &str,
    canvas_id: &str,
    parent_directory: &Path,
) -> Result<ExportSummary> {
    let source = read_source(database, workspace_id, Scope::Canvas(canvas_id)).await?;
    let Some(canvas) = source.canvases.first() else {
        return Err(ExportError::CanvasNotFound);
    };
    let name = canvas.title.clone();
    export(
        database,
        store,
        workspace_id,
        source,
        parent_directory,
        &name,
    )
    .await
}

/// Exports a workspace's active notes, canvases, and folders into a new
/// directory named after the workspace inside `parent_directory`.
///
/// # Errors
///
/// Returns an error if the workspace or parent directory is unavailable, or
/// reading or writing fails.
pub async fn export_workspace(
    database: &Database,
    store: &AttachmentStore,
    workspace_id: &str,
    parent_directory: &Path,
) -> Result<ExportSummary> {
    let source = read_source(database, workspace_id, Scope::Workspace).await?;
    let name = source.workspace_name.clone();
    export(
        database,
        store,
        workspace_id,
        source,
        parent_directory,
        &name,
    )
    .await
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

struct Canvas {
    id: String,
    folder_id: Option<String>,
    title: String,
    content: CanvasContent,
}

struct Source {
    workspace_name: String,
    snapshot: Snapshot,
    folders: Vec<Folder>,
    notes: Vec<Note>,
    /// The exported canvases, starting with the requested canvas, if any.
    canvases: Vec<Canvas>,
}

/// What an export contains.
#[derive(Clone, Copy)]
enum Scope<'a> {
    /// Every active note, canvas, and folder.
    Workspace,
    /// One note.
    Document(&'a str),
    /// One canvas and the items it references.
    Canvas(&'a str),
}

/// Reads a consistent view of the items to export.
async fn read_source(database: &Database, workspace_id: &str, scope: Scope<'_>) -> Result<Source> {
    let mut connection = connect(database).await?;
    let transaction = connection.transaction().await?;
    if !location_is_active(&transaction, workspace_id, None).await? {
        return Err(match scope {
            Scope::Workspace => ExportError::WorkspaceNotFound,
            Scope::Document(_) => ExportError::DocumentNotFound,
            Scope::Canvas(_) => ExportError::CanvasNotFound,
        });
    }
    let workspace_name = transaction
        .prepare("SELECT name FROM workspaces WHERE id = ?1")
        .await?
        .query_row([workspace_id])
        .await?
        .get(0)?;
    let snapshot = Snapshot::load(&transaction, workspace_id).await?;
    let (folders, notes, canvases) = match scope {
        Scope::Workspace => (
            read_folders(&transaction, workspace_id).await?,
            read_notes(&transaction, workspace_id, None).await?,
            read_canvases(&transaction, workspace_id, None).await?,
        ),
        Scope::Document(document_id) => (
            Vec::new(),
            read_notes(&transaction, workspace_id, Some(document_id)).await?,
            Vec::new(),
        ),
        Scope::Canvas(canvas_id) => {
            let canvases = read_referenced_canvases(&transaction, workspace_id, canvas_id).await?;
            let note_ids: BTreeSet<String> = canvases
                .iter()
                .flat_map(|canvas| targets(&canvas.content))
                .filter_map(|(_, target)| match target {
                    CanvasTarget::Note(id) => Some(id),
                    CanvasTarget::Attachment(_) | CanvasTarget::Canvas(_) => None,
                })
                .collect();
            let mut notes = Vec::with_capacity(note_ids.len());
            for note_id in &note_ids {
                notes.extend(read_notes(&transaction, workspace_id, Some(note_id)).await?);
            }
            notes.sort_by(|left, right| (&left.title, &left.id).cmp(&(&right.title, &right.id)));
            (Vec::new(), notes, canvases)
        }
    };
    transaction.commit().await?;
    Ok(Source {
        workspace_name,
        snapshot,
        folders,
        notes,
        canvases,
    })
}

/// Reads an active canvas and every active canvas it references, directly or
/// through other canvases, starting with the canvas itself.
async fn read_referenced_canvases(
    connection: &Connection,
    workspace_id: &str,
    canvas_id: &str,
) -> Result<Vec<Canvas>> {
    let mut canvases = Vec::new();
    let mut seen = HashSet::from([canvas_id.to_owned()]);
    let mut pending = vec![canvas_id.to_owned()];
    while let Some(id) = pending.pop() {
        let Some(canvas) = read_canvases(connection, workspace_id, Some(&id))
            .await?
            .pop()
        else {
            continue;
        };
        for (_, target) in targets(&canvas.content) {
            if let CanvasTarget::Canvas(target_id) = target
                && seen.insert(target_id.clone())
            {
                pending.push(target_id);
            }
        }
        canvases.push(canvas);
    }
    if canvases.is_empty() {
        return Err(ExportError::CanvasNotFound);
    }
    Ok(canvases)
}

async fn read_canvases(
    connection: &Connection,
    workspace_id: &str,
    canvas_id: Option<&str>,
) -> Result<Vec<Canvas>> {
    let mut rows = connection
        .query(
            "SELECT c.id, c.folder_id, r.title, r.content FROM active_canvases c
             JOIN canvas_revisions r ON r.canvas_id = c.id AND r.revision = c.current_revision
             WHERE c.workspace_id = ?1 AND (?2 IS NULL OR c.id = ?2)
             ORDER BY r.title, c.id",
            params![workspace_id, canvas_id],
        )
        .await?;
    let mut canvases = Vec::new();
    while let Some(row) = rows.next().await? {
        let content = notium_canvases::content::parse(&row.get::<String>(3)?).map_err(|error| {
            ExportError::Database(format!("Stored canvas content is invalid: {error}"))
        })?;
        canvases.push(Canvas {
            id: row.get(0)?,
            folder_id: row.get(1)?,
            title: row.get(2)?,
            content,
        });
    }
    Ok(canvases)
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
    parent_directory: &Path,
    name: &str,
) -> Result<ExportSummary> {
    let mut layout = Layout::new();
    let directories = place_folders(&mut layout, &source.folders);

    let mut place = |folder_id: Option<&String>, title: &str, extension: &str| {
        let directory = folder_id
            .and_then(|id| directories.get(id))
            .cloned()
            .unwrap_or_default();
        let file = layout.allocate(&directory, title, extension);
        Placed { directory, file }
    };
    let placed: HashMap<&str, Placed> = source
        .notes
        .iter()
        .map(|note| {
            let placed = place(note.folder_id.as_ref(), &note.title, ".md");
            (note.id.as_str(), placed)
        })
        .collect();
    let placed_canvases: HashMap<&str, Placed> = source
        .canvases
        .iter()
        .map(|canvas| {
            let placed = place(canvas.folder_id.as_ref(), &canvas.title, ".canvas");
            (canvas.id.as_str(), placed)
        })
        .collect();

    let mut attachments = HashMap::new();
    let mut copies = Vec::new();
    let attachment_dir = vec![ATTACHMENTS_DIR.to_owned()];
    let referenced: Vec<String> = source
        .notes
        .iter()
        .map(|note| note.markdown.as_str())
        .chain(source.canvases.iter().flat_map(|canvas| {
            canvas
                .content
                .nodes
                .iter()
                .filter_map(|node| match &node.content {
                    NodeContent::Text { text } => Some(text.as_str()),
                    _ => None,
                })
        }))
        .flat_map(attachment_references)
        .chain(
            source
                .canvases
                .iter()
                .flat_map(|canvas| targets(&canvas.content))
                .filter_map(|(_, target)| match target {
                    CanvasTarget::Attachment(id) => Some(id),
                    CanvasTarget::Note(_) | CanvasTarget::Canvas(_) => None,
                }),
        )
        // Collected so that no borrowing iterator is held across the awaits below.
        .collect::<Vec<_>>();
    for id in referenced {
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

    let exporter = Exporter::new(&source.snapshot);
    let targets = Targets {
        notes: &placed,
        canvases: &placed_canvases,
        attachments: &attachments,
        attachment_dir: &attachment_dir,
    };
    let mut files = Vec::with_capacity(source.notes.len() + source.canvases.len());
    for note in &source.notes {
        let Some(from) = placed.get(note.id.as_str()) else {
            continue;
        };
        let markdown = exporter.rewrite(&note.id, &note.markdown, |target| {
            targets.relative_path(&from.directory, target)
        });
        let mut path = from.directory.clone();
        path.push(from.file.clone());
        files.push((path, markdown));
    }
    let notes = u32::try_from(files.len()).unwrap_or(u32::MAX);

    for canvas in &source.canvases {
        let Some(own) = placed_canvases.get(canvas.id.as_str()) else {
            continue;
        };
        // Links in text cards become relative to the exported canvas file.
        let mut content = canvas.content.clone();
        for node in &mut content.nodes {
            if let NodeContent::Text { text } = &mut node.content {
                *text = exporter.rewrite(&canvas.id, text, |target| {
                    targets.relative_path(&own.directory, target)
                });
            }
        }
        let file = JsonCanvas::from_content(&content, |target| {
            let (directory, file) = match target {
                CanvasTarget::Note(id) => placed
                    .get(id.as_str())
                    .map(|to| (to.directory.as_slice(), to.file.as_str()))?,
                CanvasTarget::Attachment(id) => {
                    (attachment_dir.as_slice(), attachments.get(id)?.as_str())
                }
                CanvasTarget::Canvas(id) => placed_canvases
                    .get(id.as_str())
                    .map(|to| (to.directory.as_slice(), to.file.as_str()))?,
            };
            Some(relative_path(&[], directory, file).join("/"))
        });
        let json = file
            .to_json()
            .map_err(|error| ExportError::Storage(error.to_string()))?;
        let mut path = own.directory.clone();
        path.push(own.file.clone());
        files.push((path, json));
    }
    let canvases = u32::try_from(source.canvases.len()).unwrap_or(u32::MAX);

    let attachments = u32::try_from(copies.len()).unwrap_or(u32::MAX);
    let plan = Plan {
        directories: directories.into_values().collect(),
        files,
        attachments: copies,
    };
    let parent_directory = parent_directory.to_path_buf();
    let name = portable_name(name);
    let directory = tokio::task::spawn_blocking(move || write_plan(&parent_directory, &name, plan))
        .await
        .map_err(|error| ExportError::Storage(error.to_string()))??;
    Ok(ExportSummary {
        directory: directory.to_string_lossy().into_owned(),
        notes,
        canvases,
        attachments,
    })
}

/// The exported locations of notes, canvases, and attachments.
struct Targets<'a> {
    notes: &'a HashMap<&'a str, Placed>,
    canvases: &'a HashMap<&'a str, Placed>,
    attachments: &'a HashMap<String, String>,
    attachment_dir: &'a [String],
}

impl Targets<'_> {
    /// Returns the path segments from a directory to an exported target.
    fn relative_path(&self, from: &[String], target: ExportTarget<'_>) -> Option<Vec<String>> {
        match target {
            ExportTarget::Note(id) => self
                .notes
                .get(id)
                .map(|to| relative_path(from, &to.directory, &to.file)),
            ExportTarget::Canvas(id) => self
                .canvases
                .get(id)
                .map(|to| relative_path(from, &to.directory, &to.file)),
            ExportTarget::Attachment(id) => self
                .attachments
                .get(id)
                .map(|name| relative_path(from, self.attachment_dir, name)),
        }
    }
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
