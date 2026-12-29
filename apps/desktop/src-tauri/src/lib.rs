pub mod lifecycle;
pub mod lifecycle_controller;

pub mod geometry;
pub mod resource_coordinator;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .run(tauri::generate_context!())
        .expect("Patico Desktop runtime failed");
}
