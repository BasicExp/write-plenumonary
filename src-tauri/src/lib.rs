mod atomic;
mod commands;
mod watcher;

use commands::AppState;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_process::init())
        .manage(AppState::default())
        .invoke_handler(tauri::generate_handler![
            commands::open_project,
            commands::close_project,
            commands::list_files,
            commands::read_file,
            commands::write_file,
            commands::create_dir,
            commands::delete_entry,
            commands::rename_entry,
            commands::read_global_settings_file,
            commands::write_global_settings_file,
            commands::write_export_file,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Plenumonary");
}
