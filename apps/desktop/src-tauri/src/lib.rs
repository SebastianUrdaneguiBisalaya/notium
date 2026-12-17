//! Tauri application wiring and the shared IPC registry.

/// Builds the IPC registry shared by the app and the TypeScript exporter.
pub fn ipc() -> tauri_specta::Builder<tauri::Wry> {
    tauri_specta::Builder::new()
}

/// Starts the desktop application.
///
/// # Errors
///
/// Returns an error if Tauri cannot initialize or run the app.
pub fn run() -> tauri::Result<()> {
    let ipc = ipc();
    tauri::Builder::default()
        .plugin(tauri_plugin_updater::Builder::new().build())
        .invoke_handler(ipc.invoke_handler())
        .setup(move |app| {
            ipc.mount_events(app)?;
            Ok(())
        })
        .run(tauri::generate_context!())
}
