//! DooDooDaw - Native audio engine (Phase 2).
//!
//! Rust implementation of the `DddEngine` contract. It runs on a dedicated
//! audio thread via `cpal` and is driven from the Tauri frontend through IPC
//! commands. The UI layer (`src/ui/`) does not change: it only knows the
//! TypeScript `DddEngine` interface, which a thin Tauri bridge will map onto
//! these commands.

mod engine;
mod synth;
mod effects;
mod mixer;

use crate::engine::NativeEngine;
use tauri::{Builder, Manager, State};
use std::sync::{Arc, Mutex};
use serde_json::Value;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
  Builder::default()
    .plugin(tauri_plugin_log::Builder::default().build())
    .manage(Arc::new(Mutex::new(NativeEngine::new())))
    .invoke_handler(tauri::generate_handler![
      cmd_init,
      cmd_load_project,
      cmd_play,
      cmd_stop,
      cmd_launch_clip,
      cmd_stop_clip,
      cmd_set_track_param,
      cmd_set_master_volume,
      cmd_add_effect,
      cmd_remove_effect,
      cmd_set_effect_param,
      cmd_set_effect_enabled,
      cmd_set_track_mute,
      cmd_set_track_solo,
      cmd_toggle_metronome,
      cmd_set_automation_lane,
      cmd_remove_automation_lane,
      cmd_render_to_wav,
    ])
    .run(tauri::generate_context!())
    .expect("error while running tauri application");
}

// ---- Comandos Tauri ----

#[tauri::command]
fn cmd_init(state: State<'_, Arc<Mutex<NativeEngine>>>) -> Result<(), String> {
  let mut engine = state.lock().map_err(|e| e.to_string())?;
  engine.init()
}

#[tauri::command]
fn cmd_load_project(
  state: State<'_, Arc<Mutex<NativeEngine>>>,
  project: Value,
) -> Result<(), String> {
  let mut engine = state.lock().map_err(|e| e.to_string())?;
  engine.load_project(project)
}

#[tauri::command]
fn cmd_play(
  state: State<'_, Arc<Mutex<NativeEngine>>>,
  scene: Option<u32>,
) -> Result<(), String> {
  let mut engine = state.lock().map_err(|e| e.to_string())?;
  engine.play(scene)
}

#[tauri::command]
fn cmd_stop(state: State<'_, Arc<Mutex<NativeEngine>>>) -> Result<(), String> {
  let mut engine = state.lock().map_err(|e| e.to_string())?;
  engine.stop()
}

#[tauri::command]
fn cmd_launch_clip(
  state: State<'_, Arc<Mutex<NativeEngine>>>,
  track_id: String,
  slot_index: u32,
) -> Result<(), String> {
  let mut engine = state.lock().map_err(|e| e.to_string())?;
  engine.launch_clip(track_id, slot_index)
}

#[tauri::command]
fn cmd_stop_clip(
  state: State<'_, Arc<Mutex<NativeEngine>>>,
  track_id: String,
  slot_index: u32,
) -> Result<(), String> {
  let mut engine = state.lock().map_err(|e| e.to_string())?;
  engine.stop_clip(track_id, slot_index)
}

#[tauri::command]
fn cmd_set_track_param(
  state: State<'_, Arc<Mutex<NativeEngine>>>,
  track_id: String,
  param: String,
  value: f64,
) -> Result<(), String> {
  let mut engine = state.lock().map_err(|e| e.to_string())?;
  engine.set_track_param(track_id, param, value)
}

#[tauri::command]
fn cmd_set_master_volume(
  state: State<'_, Arc<Mutex<NativeEngine>>>,
  value: f64,
) -> Result<(), String> {
  let mut engine = state.lock().map_err(|e| e.to_string())?;
  engine.set_master_volume(value)
}

#[tauri::command]
fn cmd_add_effect(
  state: State<'_, Arc<Mutex<NativeEngine>>>,
  track_id: String,
  r#type: String,
) -> Result<String, String> {
  let mut engine = state.lock().map_err(|e| e.to_string())?;
  engine.add_effect(track_id, r#type)
}

#[tauri::command]
fn cmd_remove_effect(
  state: State<'_, Arc<Mutex<NativeEngine>>>,
  track_id: String,
  effect_id: String,
) -> Result<(), String> {
  let mut engine = state.lock().map_err(|e| e.to_string())?;
  engine.remove_effect(track_id, effect_id)
}

#[tauri::command]
fn cmd_set_effect_param(
  state: State<'_, Arc<Mutex<NativeEngine>>>,
  track_id: String,
  effect_id: String,
  param_id: String,
  value: f64,
) -> Result<(), String> {
  let mut engine = state.lock().map_err(|e| e.to_string())?;
  engine.set_effect_param(track_id, effect_id, param_id, value)
}

#[tauri::command]
fn cmd_set_effect_enabled(
  state: State<'_, Arc<Mutex<NativeEngine>>>,
  track_id: String,
  effect_id: String,
  enabled: bool,
) -> Result<(), String> {
  let mut engine = state.lock().map_err(|e| e.to_string())?;
  engine.set_effect_enabled(track_id, effect_id, enabled)
}

#[tauri::command]
fn cmd_set_track_mute(
  state: State<'_, Arc<Mutex<NativeEngine>>>,
  track_id: String,
  muted: bool,
) -> Result<(), String> {
  let mut engine = state.lock().map_err(|e| e.to_string())?;
  engine.set_track_mute(track_id, muted)
}

#[tauri::command]
fn cmd_set_track_solo(
  state: State<'_, Arc<Mutex<NativeEngine>>>,
  track_id: String,
  solo: bool,
) -> Result<(), String> {
  let mut engine = state.lock().map_err(|e| e.to_string())?;
  engine.set_track_solo(track_id, solo)
}

#[tauri::command]
fn cmd_toggle_metronome(
  state: State<'_, Arc<Mutex<NativeEngine>>>,
  enabled: bool,
) -> Result<(), String> {
  let mut engine = state.lock().map_err(|e| e.to_string())?;
  engine.set_metronome(enabled)
}

#[tauri::command]
fn cmd_set_automation_lane(
  state: State<'_, Arc<Mutex<NativeEngine>>>,
  track_id: String,
  device_id: String,
  param_id: String,
  points: Vec<crate::engine::AutomationPointData>,
) -> Result<(), String> {
  let mut engine = state.lock().map_err(|e| e.to_string())?;
  engine.set_automation_lane(track_id, device_id, param_id, points)
}

#[tauri::command]
fn cmd_remove_automation_lane(
  state: State<'_, Arc<Mutex<NativeEngine>>>,
  lane_id: String,
) -> Result<(), String> {
  let mut engine = state.lock().map_err(|e| e.to_string())?;
  engine.remove_automation_lane(lane_id)
}

#[tauri::command]
fn cmd_render_to_wav(
  state: State<'_, Arc<Mutex<NativeEngine>>>,
) -> Result<Option<(Vec<u8>, u32)>, String> {
  let mut engine = state.lock().map_err(|e| e.to_string())?;
  engine.render_to_wav()
}
