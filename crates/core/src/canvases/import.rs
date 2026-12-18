//! JSON Canvas files imported as editable canvases.

use std::{fs, path::Path};

use notium_canvases::json_canvas::JsonCanvas;
use notium_export::workspace_paths;

use crate::{Database, write};

use super::{Canvas, CanvasError, Result};

/// Imports a JSON Canvas 1.0 `.canvas` file as a canvas with an initial
/// revision.
///
/// The canvas is titled after the file name without its extension. File
/// nodes and group backgrounds keep the note, canvas, or attachment that their
/// path names as a workspace export writes it, such as `Projects/Plan.md`,
/// `Board.canvas`, or `attachments/diagram.png`, matching names made portable
/// by the export or, failing that, a file name only one item has. Other file
/// nodes become text nodes that show the path, and other backgrounds are left
/// out.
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
    let title = canvas_title(source_path).ok_or(CanvasError::UnsupportedImport)?;
    let file = read_canvas_file(source_path)?;
    write(database, async |transaction| {
        let paths = workspace_paths(transaction, workspace_id).await?;
        let content = file.into_content(|path| paths.find(path).cloned());
        let canvas =
            notium_canvases::create(transaction, workspace_id, folder_id, title, &content).await?;
        notium_links::rebuild(transaction, workspace_id).await?;
        Ok(canvas)
    })
    .await
}

/// Returns the title of a `.canvas` file: its name without the extension.
pub(crate) fn canvas_title(path: &Path) -> Option<&str> {
    path.extension()
        .filter(|extension| extension.eq_ignore_ascii_case("canvas"))?;
    path.file_stem()?.to_str()
}

/// Reads and parses a JSON Canvas file, ignoring a leading byte order mark.
///
/// # Errors
///
/// Returns an error if the file cannot be read, is not UTF-8, or is not a
/// JSON Canvas file.
pub(crate) fn read_canvas_file(path: &Path) -> Result<JsonCanvas> {
    let bytes =
        fs::read(path).map_err(|error| CanvasError::SourceUnavailable(error.to_string()))?;
    let json = String::from_utf8(bytes).map_err(|_| CanvasError::UnsupportedImport)?;
    JsonCanvas::parse(json.strip_prefix('\u{feff}').unwrap_or(&json))
        .map_err(CanvasError::InvalidContent)
}
