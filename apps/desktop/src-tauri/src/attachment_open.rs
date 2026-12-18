//! Opens a stored attachment with the system's app for its type.

use std::{
    fs,
    path::{Path, PathBuf},
};

use notium_core::{
    Database,
    attachments::{self, AttachmentError, AttachmentStore},
};
use tauri::{AppHandle, Manager, State};
use tauri_plugin_opener::OpenerExt;

/// Types that only show content. Anything else could run code when opened.
const VIEWABLE: &[&str] = &[
    "avif", "bmp", "csv", "doc", "docx", "epub", "gif", "jpeg", "jpg", "key", "m4a", "md", "mov",
    "mp3", "mp4", "numbers", "odp", "ods", "odt", "pages", "pdf", "png", "ppt", "pptx", "rtf",
    "tif", "tiff", "txt", "wav", "webm", "webp", "xls", "xlsx",
];

fn is_viewable(path: &Path) -> bool {
    path.extension()
        .and_then(|extension| extension.to_str())
        .is_some_and(|extension| VIEWABLE.contains(&extension.to_ascii_lowercase().as_str()))
}

fn storage(error: impl std::fmt::Display) -> AttachmentError {
    AttachmentError::Storage(error.to_string())
}

/// Opens a copy that carries the file's name, so edits never change the stored
/// original. Types that are not safe to open are shown in the file manager.
#[tauri::command]
pub async fn open_attachment_externally(
    app: AppHandle,
    database: State<'_, Database>,
    store: State<'_, AttachmentStore>,
    workspace_id: String,
    attachment_id: String,
) -> Result<(), AttachmentError> {
    let file = attachments::open(&database, &store, &workspace_id, &attachment_id).await?;
    let name = Path::new(&file.attachment.file_name)
        .file_name()
        .ok_or_else(|| storage("The file has no usable name"))?
        .to_owned();
    let directory = app
        .path()
        .app_cache_dir()
        .map_err(storage)?
        .join("opened")
        .join(&file.attachment.id);
    fs::create_dir_all(&directory).map_err(storage)?;
    let copy: PathBuf = directory.join(name);
    fs::copy(&file.path, &copy).map_err(storage)?;
    if is_viewable(&copy) {
        app.opener()
            .open_path(copy.to_string_lossy(), None::<&str>)
            .map_err(storage)
    } else {
        app.opener().reveal_item_in_dir(&copy).map_err(storage)
    }
}

#[cfg(test)]
mod tests {
    use std::path::Path;

    use super::is_viewable;

    #[test]
    fn only_opens_types_that_show_content() {
        assert!(is_viewable(Path::new("Plan.PDF")));
        for name in ["run.command", "tool.app", "setup.sh", "page.html", "README"] {
            assert!(!is_viewable(Path::new(name)), "{name}");
        }
    }
}
