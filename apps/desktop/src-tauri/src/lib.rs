//! Tauri application wiring and the shared IPC registry.

mod attachment_commands;
mod attachment_open;
mod canvas_commands;
mod document_commands;
mod export_commands;
mod history_commands;
mod link_commands;
mod preference_commands;
mod search_commands;
mod trash_commands;
mod update_commands;
mod workspace_commands;

use notium_core::{
    attachments::AttachmentStore, canvases::saving::CanvasSaveQueue, documents::saving::SaveQueue,
};
use tauri::Manager;

/// Builds the IPC registry shared by the app and the TypeScript exporter.
pub fn ipc() -> tauri_specta::Builder<tauri::Wry> {
    use attachment_commands::*;
    use attachment_open::*;
    use canvas_commands::*;
    use document_commands::*;
    use export_commands::*;
    use history_commands::*;
    use link_commands::*;
    use preference_commands::*;
    use search_commands::*;
    use trash_commands::*;
    use update_commands::*;
    use workspace_commands::*;

    tauri_specta::Builder::new().commands(tauri_specta::collect_commands![
        create_workspace,
        list_workspaces,
        rename_workspace,
        delete_workspace,
        restore_workspace,
        create_folder,
        list_folders,
        rename_folder,
        move_folder,
        delete_folder,
        restore_folder,
        create_document,
        list_documents,
        get_document,
        save_document,
        move_document,
        delete_document,
        restore_document,
        submit_document_save,
        flush_document_save,
        list_document_revisions,
        get_document_revision,
        compare_document_revisions,
        restore_document_revision,
        create_canvas,
        import_canvas,
        list_canvases,
        get_canvas,
        list_referencing_canvases,
        save_canvas,
        convert_canvas_card,
        move_canvas,
        delete_canvas,
        restore_canvas,
        set_canvas_viewport,
        submit_canvas_save,
        flush_canvas_save,
        list_canvas_revisions,
        get_canvas_revision,
        restore_canvas_revision,
        get_document_links,
        get_canvas_links,
        get_workspace_graph,
        search_workspace,
        attach_file,
        attach_bytes,
        list_attachments,
        open_attachment,
        open_attachment_externally,
        delete_attachment,
        restore_attachment,
        import_markdown,
        import_folder,
        export_document,
        export_canvas,
        export_workspace,
        permanently_delete_document,
        permanently_delete_canvas,
        permanently_delete_folder,
        permanently_delete_workspace,
        permanently_delete_attachment,
        compact_database,
        get_preferences,
        update_preferences,
        complete_onboarding,
        check_for_update,
        install_update,
    ])
}

/// Starts the desktop application.
///
/// # Errors
///
/// Returns an error if Tauri cannot initialize or run the app.
pub fn run() -> tauri::Result<()> {
    let ipc = ipc();
    let context = tauri::generate_context!();
    let mut builder = tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init());
    if context.config().plugins.0.contains_key("updater") {
        builder = builder.plugin(tauri_plugin_updater::Builder::new().build());
    }
    builder
        .invoke_handler(ipc.invoke_handler())
        .setup(move |app| {
            let app_data_dir = app.path().app_data_dir()?;
            let database = tauri::async_runtime::block_on(notium_core::initialize(&app_data_dir))?;
            let store = AttachmentStore::new(&app_data_dir)?;
            tauri::async_runtime::block_on(notium_core::attachments::recover(&database, &store))?;
            app.manage(store);
            app.manage(update_commands::PendingUpdate::default());
            app.manage(SaveQueue::new(database.clone()));
            app.manage(CanvasSaveQueue::new(database.clone()));
            app.manage(database);
            ipc.mount_events(app)?;
            Ok(())
        })
        .run(context)
}
