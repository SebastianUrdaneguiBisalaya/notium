//! Application-managed attachment files in the local app data directory.

use std::{
    collections::HashSet,
    fs,
    io::{self, Read, Write},
    path::{Path, PathBuf},
};

use tempfile::NamedTempFile;

const ATTACHMENTS_DIR: &str = "attachments";
const STAGING_DIR: &str = ".staging";

/// The directory that holds attachment bytes, named by attachment identifier.
///
/// Files are first written to a staging directory and only moved into place
/// once their contents are complete and synced to disk.
#[derive(Clone, Debug)]
pub struct AttachmentStore {
    root: PathBuf,
}

impl AttachmentStore {
    /// Creates the attachment directories inside the application data directory.
    ///
    /// # Errors
    ///
    /// Returns an error if a directory cannot be created.
    pub fn new(app_data_dir: &Path) -> io::Result<Self> {
        let store = Self {
            root: app_data_dir.join(ATTACHMENTS_DIR),
        };
        fs::create_dir_all(store.staging_dir())?;
        Ok(store)
    }

    /// Returns the location of an attachment's bytes.
    ///
    /// Callers must confirm that the identifier names stored metadata.
    pub fn file_path(&self, attachment_id: &str) -> PathBuf {
        self.root.join(attachment_id)
    }

    fn staging_dir(&self) -> PathBuf {
        self.root.join(STAGING_DIR)
    }

    /// Copies a source into a synced staging file.
    ///
    /// The staging file is removed when the returned value is dropped without
    /// being committed, including after a failed copy.
    pub(crate) fn stage(&self, source: &mut impl Read) -> io::Result<StagedFile> {
        let mut file = NamedTempFile::new_in(self.staging_dir())?;
        let size = io::copy(source, &mut file)?;
        file.flush()?;
        file.as_file().sync_all()?;
        Ok(StagedFile { file, size })
    }

    /// Removes interrupted staging files and files that have no metadata.
    pub(crate) fn remove_untracked(&self, tracked: &HashSet<String>) -> io::Result<()> {
        for entry in fs::read_dir(self.staging_dir())? {
            remove_entry(&entry?.path())?;
        }
        for entry in fs::read_dir(&self.root)? {
            let entry = entry?;
            let name = entry.file_name();
            if name == STAGING_DIR {
                continue;
            }
            if !name.to_str().is_some_and(|name| tracked.contains(name)) {
                remove_entry(&entry.path())?;
            }
        }
        Ok(())
    }
}

/// Complete attachment bytes waiting for their metadata to be recorded.
pub(crate) struct StagedFile {
    file: NamedTempFile,
    pub(crate) size: u64,
}

impl StagedFile {
    /// Moves the staged bytes to their final location.
    pub(crate) fn commit(self, destination: &Path) -> io::Result<()> {
        self.file
            .persist(destination)
            .map_err(|error| error.error)?;
        Ok(())
    }
}

fn remove_entry(path: &Path) -> io::Result<()> {
    if path.is_dir() {
        fs::remove_dir_all(path)
    } else {
        fs::remove_file(path)
    }
}
