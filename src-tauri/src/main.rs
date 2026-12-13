#![windows_subsystem = "windows"]

use doodoodaw_native::NativeEngine;
use tauri::{Builder, Manager, State};
use std::sync::{Arc, Mutex};

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
  Builder::default()
    .plugin(tauri_plugin_log::Builder::default().build())
    .manage(Arc::new(Mutex::new(NativeEngine::new())))
    .invoke_handler(tauri::generate_handler![
      doodoodaw_native::cmd_init,
      doodoodaw_native::cmd_load_project,
      doodoodaw_native::cmd_play,
      doodoodaw_native::cmd_stop,
      doodoodaw_native::cmd_launch_clip,
      doodoodaw_native::cmd_stop_clip,
      doodoodaw_native::cmd_set_track_param,
      doodoodaw_native::cmd_set_master_volume,
      doodoodaw_native::cmd_add_effect,
      doodoodaw_native::cmd_remove_effect,
      doodoodaw_native::cmd_set_effect_param,
      doodoodaw_native::cmd_set_effect_enabled,
      doodoodaw_native::cmd_set_track_mute,
      doodoodaw_native::cmd_set_track_solo,
      doodoodaw_native::cmd_toggle_metronome,
      doodoodaw_native::cmd_set_automation_lane,
      doodoodaw_native::cmd_remove_automation_lane,
      doodoodaw_native::cmd_render_to_wav,
    ])
    .run(tauri::generate_context!())
    .expect("error while running tauri application");
}
