//! Staged writing of an export directory.

use std::{
    fs,
    io::ErrorKind,
    path::{Path, PathBuf},
};

use crate::{ExportError, Result, layout::ATTACHMENTS_DIR};

const MAX_NAME_ATTEMPTS: u32 = 1000;

/// Everything an export writes, relative to its directory.
pub(crate) struct Plan {
    /// Folder paths to create, including empty folders.
    pub directories: Vec<Vec<String>>,
    /// Note and canvas paths and their exported contents.
    pub files: Vec<(Vec<String>, String)>,
    /// Attachment file names and the stored files to copy.
    pub attachments: Vec<(String, PathBuf)>,
}

/// Writes a plan to a staging directory in `parent`, then moves it to the
/// first unused name among `name`, `name 2`, `name 3`, and so on.
///
/// Returns the path of the created export directory.
pub(crate) fn write_plan(parent: &Path, name: &str, plan: Plan) -> Result<PathBuf> {
    if !parent.is_dir() {
        return Err(ExportError::DestinationUnavailable(
            "Directory does not exist".to_owned(),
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
    for (path, contents) in &plan.files {
        let path = join(root, path);
        if let Some(directory) = path.parent() {
            fs::create_dir_all(directory).map_err(storage)?;
        }
        fs::write(path, contents).map_err(storage)?;
    }
    if !plan.attachments.is_empty() {
        let directory = root.join(ATTACHMENTS_DIR);
        fs::create_dir(&directory).map_err(storage)?;
        for (name, source) in &plan.attachments {
            fs::copy(source, directory.join(name)).map_err(storage)?;
        }
    }

    // Keep the staging directory only once it is about to be moved into place.
    let staged = staging.keep();
    let result = move_to_unused_name(&staged, parent, name);
    if result.is_err() {
        let _ = fs::remove_dir_all(&staged);
    }
    result
}

fn move_to_unused_name(staged: &Path, parent: &Path, name: &str) -> Result<PathBuf> {
    for counter in 1..=MAX_NAME_ATTEMPTS {
        let candidate = if counter == 1 {
            parent.join(name)
        } else {
            parent.join(format!("{name} {counter}"))
        };
        match fs::symlink_metadata(&candidate) {
            Ok(_) => continue,
            Err(error) if error.kind() == ErrorKind::NotFound => {}
            Err(error) => return Err(storage(error)),
        }
        match fs::rename(staged, &candidate) {
            Ok(()) => return Ok(candidate),
            // Another process created the name after the check.
            Err(error)
                if matches!(
                    error.kind(),
                    ErrorKind::AlreadyExists | ErrorKind::DirectoryNotEmpty
                ) => {}
            Err(error) => return Err(storage(error)),
        }
    }
    Err(ExportError::DestinationUnavailable(
        "No unused export directory name".to_owned(),
    ))
}

fn join(root: &Path, segments: &[String]) -> PathBuf {
    segments
        .iter()
        .fold(root.to_path_buf(), |path, segment| path.join(segment))
}

fn storage(error: std::io::Error) -> ExportError {
    ExportError::Storage(error.to_string())
}
