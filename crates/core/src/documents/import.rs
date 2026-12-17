//! Markdown files imported as editable notes.

use std::{fs, path::Path};

use crate::Database;

use super::{Document, DocumentError, Result, create};

/// Imports a `.md` file as a note with an initial revision.
///
/// The note is titled after the file name without its extension and keeps the
/// file's Markdown, without a leading byte order mark.
///
/// # Errors
///
/// Returns an error if the file is not a readable UTF-8 `.md` file, the
/// location is unavailable, or storage fails.
pub async fn import_markdown(
    database: &Database,
    workspace_id: &str,
    folder_id: Option<&str>,
    source_path: &Path,
) -> Result<Document> {
    let is_markdown = source_path
        .extension()
        .is_some_and(|extension| extension.eq_ignore_ascii_case("md"));
    let title = source_path
        .file_stem()
        .and_then(|stem| stem.to_str())
        .filter(|_| is_markdown)
        .ok_or(DocumentError::UnsupportedImport)?;
    let bytes = fs::read(source_path)
        .map_err(|error| DocumentError::SourceUnavailable(error.to_string()))?;
    let markdown = String::from_utf8(bytes).map_err(|_| DocumentError::UnsupportedImport)?;
    let markdown = markdown.strip_prefix('\u{feff}').unwrap_or(&markdown);
    create(database, workspace_id, folder_id, title, markdown).await
}
