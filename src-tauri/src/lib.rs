pub mod atomic_file;
pub mod broker;
pub mod chat_ipc;
pub mod credentials;
pub mod cua;
pub mod encoding;
pub mod ipc;
pub mod lifecycle;
pub mod logging;
pub mod pi_runtime;
pub mod process_tree;
pub mod provider;
pub mod settings;
pub mod store;

use tauri::Manager;

pub fn run() {
    logging::init_log_dir();
    logging::log_event("info", "app.start", "Droid for Windows starting");

    let app = tauri::Builder::default()
        .setup(|app| {
            lifecycle::on_setup(app)?;
            let runtime = pi_runtime::PiRuntime::initialize(app);
            app.manage(runtime);
            Ok(())
        })
        .on_window_event(lifecycle::on_window_event)
        .invoke_handler(tauri::generate_handler![
            ipc::app_info,
            ipc::health_check,
            ipc::log_frontend_event,
            chat_ipc::runtime_status,
            chat_ipc::chat_list_conversations,
            chat_ipc::chat_get_conversation,
            chat_ipc::chat_create_conversation,
            chat_ipc::chat_rename_conversation,
            chat_ipc::chat_set_conversation_pinned,
            chat_ipc::chat_set_conversation_archived,
            chat_ipc::chat_delete_conversation,
            chat_ipc::chat_send_message,
            chat_ipc::chat_cancel_run,
            chat_ipc::provider_get,
            chat_ipc::provider_save,
            chat_ipc::provider_fetch_models,
            chat_ipc::provider_test,
            chat_ipc::settings_get,
            chat_ipc::settings_save,
            chat_ipc::approval_respond,
            chat_ipc::cua_status,
            chat_ipc::cua_take_control,
            chat_ipc::cua_resume
        ])
        .build(tauri::generate_context!())
        .expect("failed to build the Droid application");

    app.run(|app_handle, event| {
        if let tauri::RunEvent::Exit = event {
            let runtime = app_handle.state::<pi_runtime::PiRuntime>();
            runtime.shutdown_all();
        }
    });
}
