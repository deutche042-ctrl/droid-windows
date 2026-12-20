pub mod ipc;
pub mod lifecycle;
pub mod logging;

pub fn run() {
    logging::init_log_dir();
    logging::log_event("info", "app.start", "Droid for Windows starting");

    tauri::Builder::default()
        .setup(|app| {
            lifecycle::on_setup(app)?;
            Ok(())
        })
        .on_window_event(|window, event| lifecycle::on_window_event(window, event))
        .invoke_handler(tauri::generate_handler![
            ipc::app_info,
            ipc::health_check,
            ipc::log_frontend_event
        ])
        .run(tauri::generate_context!())
        .expect("failed to run the Droid application");
}
