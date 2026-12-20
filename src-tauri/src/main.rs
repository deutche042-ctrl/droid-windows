#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    let args: Vec<String> = std::env::args().collect();
    if let Some(index) = args.iter().position(|arg| arg == "--runtime-check") {
        let status = droid_windows_lib::pi_runtime::runtime_check_from_installed();
        let json = serde_json::to_string_pretty(&status)
            .unwrap_or_else(|_| "{\"state\":\"error\"}".to_string());
        if let Some(path) = args.get(index + 1) {
            if std::fs::write(path, json).is_err() {
                std::process::exit(2);
            }
        }
        let ready = status.state == "ready"
            && status.node_available
            && status.pi_available
            && status.adapter_available;
        std::process::exit(if ready { 0 } else { 1 });
    }
    droid_windows_lib::run();
}
