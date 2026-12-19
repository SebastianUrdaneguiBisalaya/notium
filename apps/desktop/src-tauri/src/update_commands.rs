//! Updates from the published releases. Only files signed with the release key
//! are installed, and nothing is downloaded until the user asks.

use std::sync::{Mutex, PoisonError};

use serde::Serialize;
use specta::Type;
use tauri::{AppHandle, State, ipc::Channel};
use tauri_plugin_updater::{Update, UpdaterExt};

/// The newer version found by the last check.
#[derive(Default)]
pub struct PendingUpdate(Mutex<Option<Update>>);

impl PendingUpdate {
    fn set(&self, update: Option<Update>) {
        *self.0.lock().unwrap_or_else(PoisonError::into_inner) = update;
    }

    fn get(&self) -> Option<Update> {
        self.0
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .clone()
    }
}

/// The result of looking for a newer version.
#[derive(Debug, Serialize, Type)]
#[serde(
    tag = "status",
    rename_all = "camelCase",
    rename_all_fields = "camelCase"
)]
pub enum UpdateStatus {
    /// This build has no update server, as in development.
    Unavailable,
    /// The server could not be reached or gave an unreadable answer.
    Failed,
    /// The running version is the newest one.
    UpToDate,
    /// A newer version can be installed.
    Available {
        /// The newer version.
        version: String,
        /// What changed, in Markdown.
        notes: Option<String>,
    },
}

/// How much of an update has arrived, in bytes.
#[derive(Clone, Copy, Debug, Serialize, Type)]
pub struct DownloadProgress {
    downloaded: u32,
    /// Unknown if the server does not say.
    total: Option<u32>,
}

/// Looks for a newer version.
///
/// Failures are part of the answer, so a check at startup never interrupts.
#[tauri::command]
pub async fn check_for_update(
    app: AppHandle,
    pending: State<'_, PendingUpdate>,
) -> Result<UpdateStatus, String> {
    if !app.config().plugins.0.contains_key("updater") {
        return Ok(UpdateStatus::Unavailable);
    }
    let checked = match app.updater() {
        Ok(updater) => updater.check().await,
        Err(error) => Err(error),
    };
    Ok(match checked {
        Ok(Some(update)) => {
            let status = UpdateStatus::Available {
                version: update.version.clone(),
                notes: update.body.clone(),
            };
            pending.set(Some(update));
            status
        }
        Ok(None) => UpdateStatus::UpToDate,
        Err(_) => UpdateStatus::Failed,
    })
}

/// Downloads the version found by the last check, installs it and restarts.
///
/// # Errors
///
/// Returns an error if no check found a version, or if the download, its
/// signature or the installation fails.
#[tauri::command]
pub async fn install_update(
    app: AppHandle,
    pending: State<'_, PendingUpdate>,
    progress: Channel<DownloadProgress>,
) -> Result<(), String> {
    let update = pending
        .get()
        .ok_or_else(|| "There is no update to install".to_owned())?;
    let mut downloaded = 0_u32;
    update
        .download_and_install(
            |chunk, total| {
                downloaded = downloaded.saturating_add(u32::try_from(chunk).unwrap_or(u32::MAX));
                let total = total.and_then(|total| u32::try_from(total).ok());
                // Losing a progress report changes nothing.
                let _ = progress.send(DownloadProgress { downloaded, total });
            },
            || {},
        )
        .await
        .map_err(|error| error.to_string())?;
    app.restart()
}
