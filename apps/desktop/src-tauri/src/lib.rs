//! Tauri application wiring and the shared IPC registry.

use tauri::Manager;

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
            let app_data_dir = app.path().app_data_dir()?;
            let database = tauri::async_runtime::block_on(notium_db::initialize(&app_data_dir))?;
            app.manage(database);
            ipc.mount_events(app)?;
            Ok(())
        })
        .run(tauri::generate_context!())
}
