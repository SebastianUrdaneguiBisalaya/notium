//! Staged writing of an export directory.

use std::{
    fs,
    io::ErrorKind,
    path::{Path, PathBuf},
};

use crate::{ExportError, Result, layout::ATTACHMENTS_DIR};

/// Everything an export writes, relative to its directory.
pub(crate) struct Plan {
    /// Folder paths to create, including empty folders.
    pub directories: Vec<Vec<String>>,
    /// Note paths and their exported Markdown.
    pub files: Vec<(Vec<String>, String)>,
    /// Attachment file names and the stored files to copy.
    pub attachments: Vec<(String, PathBuf)>,
}

/// Writes a plan to a staging directory beside `destination`, then moves it into place.
pub(crate) fn write_plan(destination: &Path, plan: Plan) -> Result<()> {
    match fs::symlink_metadata(destination) {
        Ok(_) => return Err(ExportError::DestinationExists),
        Err(error) if error.kind() == ErrorKind::NotFound => {}
        Err(error) => return Err(ExportError::DestinationUnavailable(error.to_string())),
    }
    let parent = match destination.parent() {
        Some(parent) if !parent.as_os_str().is_empty() => parent,
        _ => Path::new("."),
    };
    if destination.file_name().is_none() || !parent.is_dir() {
        return Err(ExportError::DestinationUnavailable(
            "Parent directory does not exist".to_owned(),
        ));
    }

    let staging = tempfile::Builder::new()
        .prefix(".notium-export-")
        .tempdir_in(parent)
        .map_err(storage)?;
    let root = staging.path();
    for directory in &plan.directories {
        fs::create_dir_all(join(root, directory)).map_err(storage)?;
    }
    for (path, markdown) in &plan.files {
        let path = join(root, path);
        if let Some(directory) = path.parent() {
            fs::create_dir_all(directory).map_err(storage)?;
        }
        fs::write(path, markdown).map_err(storage)?;
    }
    if !plan.attachments.is_empty() {
        let directory = root.join(ATTACHMENTS_DIR);
        fs::create_dir(&directory).map_err(storage)?;
        for (name, source) in &plan.attachments {
            fs::copy(source, directory.join(name)).map_err(storage)?;
        }
    }

    // Keep the staging directory only after a successful rename.
    let staged = staging.keep();
    if let Err(error) = fs::rename(&staged, destination) {
        let _ = fs::remove_dir_all(&staged);
        return Err(match error.kind() {
            ErrorKind::AlreadyExists | ErrorKind::DirectoryNotEmpty => {
                ExportError::DestinationExists
            }
            _ => storage(error),
        });
    }
    Ok(())
}

fn join(root: &Path, segments: &[String]) -> PathBuf {
    segments
        .iter()
        .fold(root.to_path_buf(), |path, segment| path.join(segment))
}

fn storage(error: std::io::Error) -> ExportError {
    ExportError::Storage(error.to_string())
}
