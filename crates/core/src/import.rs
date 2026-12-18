//! Folders of Markdown, JSON Canvas, and other files imported into a
//! workspace, such as an Obsidian vault or a Notium export.

use std::{
    collections::HashMap,
    fs,
    path::{Path, PathBuf},
};

use serde::Serialize;
use specta::Type;
use uuid::Uuid;

use notium_attachments::{AttachmentError, AttachmentStore, PendingAttachment};
use notium_canvases::{CanvasError, json_canvas::JsonCanvas, references::CanvasTarget};
use notium_documents::DocumentError;
use notium_export::PathIndex;
use notium_workspaces::{WorkspaceError, location_is_active};

use crate::{
    Database,
    canvases::import::{canvas_title, read_canvas_file},
    write,
};

/// The result of a completed folder import.
#[derive(Debug, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ImportSummary {
    /// Number of created folders.
    pub folders: u32,
    /// Number of imported notes.
    pub notes: u32,
    /// Number of imported canvases.
    pub canvases: u32,
    /// Number of imported attachments.
    pub attachments: u32,
}

/// A failure from a folder import. Nothing is imported when one occurs.
#[derive(Debug, thiserror::Error, Serialize, Type)]
#[serde(tag = "code", content = "detail", rename_all = "camelCase")]
pub enum ImportError {
    /// The source folder or one of its files cannot be read.
    #[error("Source is unavailable: {0}")]
    SourceUnavailable(String),
    /// A `.md` file, by its path in the source folder, is not UTF-8 or has a blank name.
    #[error("Note {0} must be a UTF-8 Markdown file with a name")]
    InvalidNote(String),
    /// A `.canvas` file is not a valid JSON Canvas file.
    #[error("Canvas {path} is invalid: {reason}")]
    InvalidCanvas {
        /// The path of the file in the source folder.
        path: String,
        /// What is wrong with the file.
        reason: String,
    },
    /// The workspace or target folder is unavailable.
    #[error("Import location is not active in the workspace")]
    LocationUnavailable,
    /// Files could not be copied into the attachment store.
    #[error("Import failed: {0}")]
    Storage(String),
    /// Turso could not complete the operation.
    #[error("Database operation failed: {0}")]
    Database(String),
}

impl From<turso::Error> for ImportError {
    fn from(error: turso::Error) -> Self {
        Self::Database(error.to_string())
    }
}

type Result<T> = std::result::Result<T, ImportError>;

struct SourceFile {
    directory: Vec<String>,
    name: String,
    path: PathBuf,
}

impl SourceFile {
    fn display(&self) -> String {
        let mut segments = self.directory.clone();
        segments.push(self.name.clone());
        segments.join("/")
    }
}

struct NoteFile {
    source: SourceFile,
    title: String,
    markdown: String,
}

struct CanvasFile {
    source: SourceFile,
    id: String,
    title: String,
    file: JsonCanvas,
}

/// Imports the contents of a folder into a workspace folder, or the
/// workspace root, in one step.
///
/// Subfolders become folders, `.md` files become notes titled after the file
/// name, `.canvas` files become canvases, and every other file becomes an
/// attachment. Names that start with `.`, such as `.obsidian`, and symbolic
/// links are skipped. Each note and canvas gets an initial revision.
///
/// Links and images in notes whose destination names an imported attachment,
/// from the note's folder, from the source folder, or by a file name only one
/// imported file has, become references to the attachment. Other links are
/// kept as written. Canvas file nodes and group backgrounds keep the imported
/// note, canvas, or attachment their path names from the source folder,
/// found the same way; other file nodes become text nodes that show the path.
///
/// # Errors
///
/// Returns an error if the source cannot be read, a note or canvas file is
/// invalid, the location is unavailable, or storage fails. Nothing is imported
/// when an error is returned.
pub async fn import_folder(
    database: &Database,
    store: &AttachmentStore,
    workspace_id: &str,
    folder_id: Option<&str>,
    source_directory: &Path,
) -> Result<ImportSummary> {
    let (directories, files) = scan(source_directory)?;
    let mut notes = Vec::new();
    let mut canvases = Vec::new();
    let mut attachments: Vec<(SourceFile, PendingAttachment)> = Vec::new();
    for source in files {
        let extension = Path::new(&source.name)
            .extension()
            .and_then(|extension| extension.to_str())
            .map(str::to_ascii_lowercase);
        match extension.as_deref() {
            Some("md") => notes.push(read_note(source)?),
            Some("canvas") => canvases.push(read_canvas(source)?),
            _ => {
                let pending = notium_attachments::stage(store, &source.path)
                    .await
                    .map_err(|error| match error {
                        AttachmentError::SourceUnavailable(detail) => {
                            ImportError::SourceUnavailable(format!(
                                "{}: {detail}",
                                source.display()
                            ))
                        }
                        error => ImportError::Storage(error.to_string()),
                    })?;
                attachments.push((source, pending));
            }
        }
    }
    let attachment_ids: Vec<String> = attachments
        .iter()
        .map(|(_, pending)| pending.id().to_owned())
        .collect();
    let summary = ImportSummary {
        folders: count(directories.len()),
        notes: count(notes.len()),
        canvases: count(canvases.len()),
        attachments: count(attachments.len()),
    };

    let result = write(database, async |transaction| {
        if !location_is_active(transaction, workspace_id, folder_id).await? {
            return Err(ImportError::LocationUnavailable);
        }
        let mut folders = HashMap::from([(Vec::new(), folder_id.map(str::to_owned))]);
        for directory in &directories {
            let Some((name, parent)) = directory.split_last() else {
                continue;
            };
            let parent_id = folders.get(parent).cloned().flatten();
            let folder = notium_workspaces::folders::insert(
                transaction,
                workspace_id,
                parent_id.as_deref(),
                name,
            )
            .await
            .map_err(|error| folder_error(error, directory))?;
            folders.insert(directory.clone(), Some(folder.id));
        }
        let folder_of = |directory: &Vec<String>| folders.get(directory).cloned().flatten();

        let mut index = PathIndex::default();
        for (source, pending) in &attachments {
            notium_attachments::record(transaction, workspace_id, pending)
                .await
                .map_err(|error| match error {
                    AttachmentError::WorkspaceNotFound => ImportError::LocationUnavailable,
                    error => ImportError::Database(error.to_string()),
                })?;
            index.insert(
                &source.directory,
                &source.name,
                CanvasTarget::Attachment(pending.id().to_owned()),
            );
        }
        for canvas in &canvases {
            index.insert(
                &canvas.source.directory,
                &canvas.source.name,
                CanvasTarget::Canvas(canvas.id.clone()),
            );
        }
        for note in notes {
            let markdown = notium_links::link_attachments(&note.markdown, |path| {
                match index.find_from(&note.source.directory, path) {
                    Some(CanvasTarget::Attachment(id)) => Some(id.clone()),
                    _ => None,
                }
            });
            let document = notium_documents::create(
                transaction,
                workspace_id,
                folder_of(&note.source.directory).as_deref(),
                &note.title,
                &markdown,
            )
            .await
            .map_err(|error| match error {
                DocumentError::InvalidTitle => ImportError::InvalidNote(note.source.display()),
                DocumentError::LocationUnavailable | DocumentError::WorkspaceNotFound => {
                    ImportError::LocationUnavailable
                }
                error => ImportError::Database(error.to_string()),
            })?;
            index.insert(
                &note.source.directory,
                &note.source.name,
                CanvasTarget::Note(document.summary.id),
            );
        }
        for canvas in canvases {
            let own = CanvasTarget::Canvas(canvas.id.clone());
            let content = canvas
                .file
                .into_content(|path| index.find(path).filter(|target| **target != own).cloned());
            notium_canvases::create_with_id(
                transaction,
                &canvas.id,
                workspace_id,
                folder_of(&canvas.source.directory).as_deref(),
                &canvas.title,
                &content,
            )
            .await
            .map_err(|error| match error {
                CanvasError::InvalidTitle | CanvasError::InvalidContent(_) => {
                    ImportError::InvalidCanvas {
                        path: canvas.source.display(),
                        reason: error.to_string(),
                    }
                }
                CanvasError::LocationUnavailable | CanvasError::WorkspaceNotFound => {
                    ImportError::LocationUnavailable
                }
                error => ImportError::Database(error.to_string()),
            })?;
        }
        notium_links::rebuild(transaction, workspace_id).await?;
        // Move the bytes into place last, just before the import commits.
        notium_attachments::store_files(
            store,
            attachments
                .into_iter()
                .map(|(_, pending)| pending)
                .collect(),
        )
        .map_err(|error| ImportError::Storage(error.to_string()))?;
        Ok(summary)
    })
    .await;
    if result.is_err() {
        notium_attachments::remove_files(store, &attachment_ids);
    }
    result
}

fn count(length: usize) -> u32 {
    u32::try_from(length).unwrap_or(u32::MAX)
}

/// Lists the subfolders and files of a folder, parents before children and
/// each folder's entries by name, skipping hidden entries and symbolic links.
fn scan(root: &Path) -> Result<(Vec<Vec<String>>, Vec<SourceFile>)> {
    let unavailable = |error: std::io::Error| ImportError::SourceUnavailable(error.to_string());
    if !fs::metadata(root).map_err(unavailable)?.is_dir() {
        return Err(ImportError::SourceUnavailable(
            "Path is not a folder".to_owned(),
        ));
    }
    let mut directories = Vec::new();
    let mut files = Vec::new();
    let mut pending = vec![(root.to_path_buf(), Vec::new())];
    while let Some((path, directory)) = pending.pop() {
        let mut entries = Vec::new();
        for entry in fs::read_dir(&path).map_err(unavailable)? {
            let entry = entry.map_err(unavailable)?;
            let name = entry.file_name().into_string().map_err(|name| {
                ImportError::SourceUnavailable(format!(
                    "{} has a name that is not UTF-8",
                    name.to_string_lossy()
                ))
            })?;
            if name.starts_with('.') {
                continue;
            }
            entries.push((name, entry.path(), entry.file_type().map_err(unavailable)?));
        }
        entries.sort_by(|left, right| left.0.cmp(&right.0));
        let mut children = Vec::new();
        for (name, path, file_type) in entries {
            if file_type.is_dir() {
                let mut child = directory.clone();
                child.push(name);
                directories.push(child.clone());
                children.push((path, child));
            } else if file_type.is_file() {
                files.push(SourceFile {
                    directory: directory.clone(),
                    name,
                    path,
                });
            }
        }
        // Visit children in name order.
        pending.extend(children.into_iter().rev());
    }
    directories.sort_by_key(Vec::len);
    Ok((directories, files))
}

fn read_note(source: SourceFile) -> Result<NoteFile> {
    let bytes = fs::read(&source.path).map_err(|error| {
        ImportError::SourceUnavailable(format!("{}: {error}", source.display()))
    })?;
    let markdown =
        String::from_utf8(bytes).map_err(|_| ImportError::InvalidNote(source.display()))?;
    let title = Path::new(&source.name)
        .file_stem()
        .and_then(|stem| stem.to_str())
        .filter(|stem| !stem.trim().is_empty())
        .ok_or_else(|| ImportError::InvalidNote(source.display()))?
        .to_owned();
    let markdown = markdown
        .strip_prefix('\u{feff}')
        .map(str::to_owned)
        .unwrap_or(markdown);
    Ok(NoteFile {
        source,
        title,
        markdown,
    })
}

fn read_canvas(source: SourceFile) -> Result<CanvasFile> {
    let invalid = |reason: String| ImportError::InvalidCanvas {
        path: source.display(),
        reason,
    };
    let title = canvas_title(Path::new(&source.name))
        .filter(|title| !title.trim().is_empty())
        .ok_or_else(|| invalid("The file has no name".to_owned()))?
        .to_owned();
    let file = read_canvas_file(&source.path).map_err(|error| match error {
        CanvasError::SourceUnavailable(detail) => {
            ImportError::SourceUnavailable(format!("{}: {detail}", source.display()))
        }
        error => invalid(error.to_string()),
    })?;
    Ok(CanvasFile {
        source,
        id: Uuid::new_v4().to_string(),
        title,
        file,
    })
}

fn folder_error(error: WorkspaceError, directory: &[String]) -> ImportError {
    match error {
        WorkspaceError::InvalidName => ImportError::SourceUnavailable(format!(
            "Folder {} has a blank name",
            directory.join("/")
        )),
        WorkspaceError::WorkspaceNotFound | WorkspaceError::ParentUnavailable => {
            ImportError::LocationUnavailable
        }
        error => ImportError::Database(error.to_string()),
    }
}
