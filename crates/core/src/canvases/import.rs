//! JSON Canvas files imported as editable canvases.

use std::{collections::HashMap, fs, path::Path};

use notium_canvases::json_canvas::JsonCanvas;
use notium_export::ATTACHMENTS_DIR;
use notium_links::{NotePaths, Snapshot};

use crate::{Database, write};

use super::{Canvas, CanvasError, Result};

/// Imports a JSON Canvas 1.0 `.canvas` file as a canvas with an initial
/// revision.
///
/// The canvas is titled after the file name without its extension. File
/// nodes whose path, from the workspace root, names an active note become note
/// nodes, and other file nodes become text nodes that show the path. Group
/// backgrounds that point to a file in the `attachments` directory keep the
/// workspace attachment with that file name, if only one has it.
///
/// # Errors
///
/// Returns an error if the file is not a readable UTF-8 `.canvas` file, its
/// content is not a valid JSON Canvas file, the location is unavailable, or
/// storage fails. Nothing is created when an error is returned.
pub async fn import_canvas(
    database: &Database,
    workspace_id: &str,
    folder_id: Option<&str>,
    source_path: &Path,
) -> Result<Canvas> {
    let is_canvas = source_path
        .extension()
        .is_some_and(|extension| extension.eq_ignore_ascii_case("canvas"));
    let title = source_path
        .file_stem()
        .and_then(|stem| stem.to_str())
        .filter(|_| is_canvas)
        .ok_or(CanvasError::UnsupportedImport)?;
    let bytes =
        fs::read(source_path).map_err(|error| CanvasError::SourceUnavailable(error.to_string()))?;
    let json = String::from_utf8(bytes).map_err(|_| CanvasError::UnsupportedImport)?;
    let json = json.strip_prefix('\u{feff}').unwrap_or(&json);
    let file = JsonCanvas::parse(json).map_err(CanvasError::InvalidContent)?;

    write(database, async |transaction| {
        let mut backgrounds = HashMap::new();
        for path in file.background_paths() {
            if backgrounds.contains_key(path) {
                continue;
            }
            let attachment = match path
                .strip_prefix(ATTACHMENTS_DIR)
                .and_then(|rest| rest.strip_prefix('/'))
            {
                Some(name) if !name.contains('/') => {
                    notium_attachments::find_by_file_name(transaction, workspace_id, name).await?
                }
                _ => None,
            };
            backgrounds.insert(path.to_owned(), attachment);
        }
        let snapshot = Snapshot::load(transaction, workspace_id).await?;
        let notes = NotePaths::new(&snapshot);
        let content = file.into_content(
            |path| notes.find(path).map(str::to_owned),
            |path| backgrounds.get(path).cloned().flatten(),
        );
        notium_canvases::create(transaction, workspace_id, folder_id, title, &content).await
    })
    .await
}
