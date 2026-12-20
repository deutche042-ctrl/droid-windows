use std::fs;
use std::path::Path;

fn ensure_runtime_resource_placeholder() {
    let manifest_dir = Path::new(env!("CARGO_MANIFEST_DIR"));
    let Some(repo_root) = manifest_dir.parent() else {
        return;
    };
    let runtime_dir = repo_root.join("resources").join("pi-runtime");
    if runtime_dir.join("adapter").join("adapter.js").exists() {
        return;
    }
    let _ = fs::create_dir_all(&runtime_dir);
    let _ = fs::write(
        runtime_dir.join(".placeholder"),
        "Pi runtime resources are staged by scripts/stage-pi-runtime.ps1 for production builds.\n",
    );
}

fn main() {
    ensure_runtime_resource_placeholder();
    tauri_build::build();
}
