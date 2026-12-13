//! DooDooDaw - Native audio engine (Phase 2).
//!
//! Motor de audio nativo en Rust con cpal. Implementa el contrato DddEngine:
//! sintetizador polifónico, mezclador con sends/returns, efectos de insert,
//! planificador de lookahead y render a WAV.

use crate::effects::{EffectInstance, EffectType};
use crate::mixer::{Mixer, Track, TrackType, TrackMixer, InputMonitor, SendRouting};
use crate::synth::{PolySynth, OscPatch, OscillatorPart, Waveform};
use cpal::traits::{DeviceTrait, HostTrait, StreamTrait};
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use uuid::Uuid;

// ============================================================================
// Tipos de datos del proyecto (espejo de TypeScript para Rust)
// ============================================================================

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Project {
    pub schema_version: u32,
    pub name: String,
    pub bpm: f64,
    pub time_signature: [u32; 2],
    pub tracks: Vec<TrackData>,
    pub scenes: Vec<SceneData>,
    pub slots: HashMap<String, Vec<Option<ClipData>>>,
    pub master_volume: f64,
    pub master_devices: Vec<EffectData>,
    pub return_tracks: Vec<String>,
    pub sends: Vec<SendData>,
    pub automation: Vec<AutomationLaneData>,
    pub render_settings: RenderSettingsData,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct TrackData {
    pub id: String,
    pub name: String,
    pub r#type: String,
    pub color: String,
    pub mixer: TrackMixerData,
    pub devices: Vec<EffectData>,
    pub sequencer: Option<SequencerData>,
    pub output_to: Option<String>,
    pub group_id: Option<String>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct TrackMixerData {
    pub volume: f64,
    pub pan: f64,
    pub muted: bool,
    pub solo: bool,
    pub armed: bool,
    pub sends: HashMap<String, f64>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct SceneData {
    pub id: String,
    pub name: String,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct ClipData {
    pub id: String,
    pub name: String,
    pub color: String,
    pub length_beats: f64,
    pub content: ClipContentData,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(tag = "kind")]
pub enum ClipContentData {
    Synth { voice: String },
    Osc { patch: OscPatchData },
    Audio { asset_id: String },
    Midi { notes: Vec<MidiNoteData>, chord_mode: bool },
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct MidiNoteData {
    pub id: String,
    pub pitch: u8,
    pub start_beat: f64,
    pub length_beats: f64,
    pub velocity: f64,
    pub muted: bool,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct EffectData {
    pub id: String,
    pub r#type: String,
    pub enabled: bool,
    pub params: HashMap<String, f64>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct SequencerData {
    pub enabled: bool,
    pub voice: String,
    pub source: String,
    pub mode: String,
    pub steps: Vec<SequencerStepData>,
    pub arp: ArpData,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct SequencerStepData {
    pub on: bool,
    pub note: i32,
    pub velocity: f64,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct ArpData {
    pub mode: String,
    pub rate: u32,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct AutomationLaneData {
    pub id: String,
    pub track_id: String,
    pub device_id: String,
    pub param_id: String,
    pub points: Vec<AutomationPointData>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct AutomationPointData {
    pub beat: f64,
    pub value: f64,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct RenderSettingsData {
    pub mode: String,
    pub format: String,
    pub sample_rate: u32,
    pub bit_depth: u32,
    pub dither: bool,
    pub normalise_db: Option<f64>,
    pub stems: bool,
    pub include_master: bool,
    pub start_beat: f64,
    pub end_beat: Option<f64>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct OscPatchData {
    pub oscillators: Vec<OscillatorPartData>,
    pub fm: f64,
    pub cutoff: f64,
    pub resonance: f64,
    pub filter_env: f64,
    pub attack: f64,
    pub decay: f64,
    pub sustain: f64,
    pub release: f64,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct OscillatorPartData {
    pub on: bool,
    pub wave: String,
    pub octave: f64,
    pub detune: f64,
    pub level: f64,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct SendData {
    pub id: String,
    pub source_track_id: String,
    pub return_track_id: String,
    pub amount: f64,
}

// ============================================================================
// NativeEngine - implementación principal
// ============================================================================

pub struct NativeEngine {
    sample_rate: f32,
    stream: Option<cpal::Stream>,
    playing: AtomicBool,
    mixer: Mutex<Mixer>,
    synth: Mutex<PolySynth>,
    metronome: AtomicBool,
    start_ctx_time: Mutex<f64>,
    start_beat: Mutex<f64>,
    next_step_raw: Mutex<Option<u32>>,
    grid_beats: Mutex<f64>,
    project: Mutex<Option<Project>>,
}

impl NativeEngine {
    pub fn new() -> Self {
        Self {
            sample_rate: 44100.0,
            stream: None,
            playing: AtomicBool::new(false),
            mixer: Mutex::new(Mixer::new()),
            synth: Mutex::new(PolySynth::new(44100.0, 64)),
            metronome: AtomicBool::new(false),
            start_ctx_time: Mutex::new(0.0),
            start_beat: Mutex::new(0.0),
            next_step_raw: Mutex::new(None),
            grid_beats: Mutex::new(0.25),
            project: Mutex::new(None),
        }
    }

    pub fn init(&mut self) -> Result<(), String> {
        let host = cpal::default_host();
        let device = host
            .default_output_device()
            .ok_or_else(|| "No hay dispositivo de audio de salida".to_string())?;
        let config = device.default_output_config().map_err(|e| e.to_string())?;
        self.sample_rate = config.sample_rate().0 as f32;

        // Actualizar el sample rate del sintetizador y mezclador
        {
            let mut synth = self.synth.lock().map_err(|e| e.to_string())?;
            // PolySynth no tiene setter de sample_rate, se recrearía si fuera necesario
            let _ = synth;
        }

        let err_fn = |err| eprintln!("error de stream: {}", err);
        let sample_rate = self.sample_rate;
        let playing = self.playing.clone();
        let metronome = self.metronome.clone();
        let mixer = self.mixer.clone();
        let synth = self.synth.clone();
        let start_ctx_time = self.start_ctx_time.clone();
        let start_beat = self.start_beat.clone();
        let next_step_raw = self.next_step_raw.clone();
        let grid_beats = self.grid_beats.clone();

        let stream = device.build_output_stream(
            &config.into(),
            move |data: &mut [f32], _: &cpal::OutputCallbackInfo| {
                let channels = data.len() / 2; // asumir estéreo
                let playing = playing.load(Ordering::SeqCst);
                let metronome_enabled = metronome.load(Ordering::SeqCst);

                let mut synth = synth.lock().unwrap();
                let mut mixer = mixer.lock().unwrap();

                for frame in data.chunks_mut(2) {
                    let mut left = 0.0f32;
                    let mut right = 0.0f32;

                    if playing {
                        // Renderizar sintetizador
                        let (sl, sr) = synth.render_frame();
                        left += sl;
                        right += sr;

                        // Metrónomo simple
                        if metronome_enabled {
                            // Click en cada pulso de 1/4 nota
                            left += 0.0; // placeholder - se implementa con scheduler
                            right += 0.0;
                        }

                        // Renderizar mezclador
                        let (ml, mr) = mixer.render_stereo(sample_rate);
                        left += ml;
                        right += mr;
                    }

                    // Aplicar master (ya incluido en mixer.render_stereo)
                    let left = left.clamp(-1.0, 1.0);
                    let right = right.clamp(-1.0, 1.0);

                    frame[0] = left;
                    if channels > 1 {
                        frame[1] = right;
                    }
                    for c in 2..channels {
                        frame[c] = 0.0;
                    }
                }
            },
            err_fn,
            None,
        ).map_err(|e| e.to_string())?;

        stream.play().map_err(|e| e.to_string())?;
        self.stream = Some(stream);
        Ok(())
    }

    pub fn load_project(&mut self, project_value: serde_json::Value) -> Result<(), String> {
        let project: Project = serde_json::from_value(project_value)
            .map_err(|e| format!("Error parseando proyecto: {}", e))?;

        // Construir mezclador desde el proyecto
        let mut mixer = Mixer::new();

        for td in &project.tracks {
            let track_type = match td.r#type.as_str() {
                "audio" => TrackType::Audio,
                "midi" => TrackType::Midi,
                "instrument" => TrackType::Instrument,
                "group" => TrackType::Group,
                "return" => TrackType::Return,
                "master" => TrackType::Master,
                _ => TrackType::Instrument,
            };
            let mut track = Track::new(
                td.id.clone(),
                td.name.clone(),
                track_type,
                td.color.clone(),
            );
            track.mixer.volume = td.mixer.volume as f32;
            track.mixer.pan = td.mixer.pan as f32;
            track.mixer.muted = td.mixer.muted;
            track.mixer.solo = td.mixer.solo;
            track.mixer.armed = td.mixer.armed;
            track.output_to = td.output_to.clone();
            track.group_id = td.group_id.clone();

            for ed in &td.devices {
                if let Some(et) = EffectType::from_str(&ed.r#type) {
                    let mut fx = EffectInstance::new(ed.id.clone(), et);
                    fx.enabled = ed.enabled;
                    for (pid, pval) in &ed.params {
                        fx.set_param(pid, *pval as f32);
                    }
                    track.add_effect(fx);
                }
            }

            mixer.add_track(track);
        }

        // Return tracks
        for rt_id in &project.return_tracks {
            if let Some(rt_track) = project.tracks.iter().find(|t| t.id == *rt_id) {
                let track_type = match rt_track.r#type.as_str() {
                    "return" => TrackType::Return,
                    _ => TrackType::Instrument,
                };
                let mut track = Track::new(
                    rt_track.id.clone(),
                    rt_track.name.clone(),
                    track_type,
                    rt_track.color.clone(),
                );
                track.mixer.volume = rt_track.mixer.volume as f32;
                for ed in &rt_track.devices {
                    if let Some(et) = EffectType::from_str(&ed.r#type) {
                        let mut fx = EffectInstance::new(ed.id.clone(), et);
                        fx.enabled = ed.enabled;
                        for (pid, pval) in &ed.params {
                            fx.set_param(pid, *pval as f32);
                        }
                        track.add_effect(fx);
                    }
                }
                mixer.add_return_track(track);
            }
        }

        // Send routings
        for sd in &project.sends {
            mixer.add_send_routing(SendRouting {
                id: sd.id.clone(),
                source_track_id: sd.source_track_id.clone(),
                return_track_id: sd.return_track_id.clone(),
                amount: sd.amount as f32,
            });
        }

        // Master volume
        mixer.set_master_volume(project.master_volume as f32);

        // Configurar sintetizador
        {
            let mut synth = self.synth.lock().map_err(|e| e.to_string())?;
            // Aplicar parches de secuenciador si los hay
            for td in &project.tracks {
                if let Some(seq) = &td.sequencer {
                    if seq.source == "osc" {
                        let patch = self.osc_patch_data_to_rust(&seq);
                        // El parche se aplica cuando se activa el secuenciador
                        let _ = patch;
                    }
                }
            }
        }

        *self.mixer.lock().map_err(|e| e.to_string())? = mixer;
        *self.project.lock().map_err(|e| e.to_string())? = Some(project);

        Ok(())
    }

    fn osc_patch_data_to_rust(&self, _seq: &SequencerData) -> OscPatch {
        OscPatch::default()
    }

    pub fn play(&mut self, _scene: Option<u32>) -> Result<(), String> {
        self.playing.store(true, Ordering::SeqCst);
        *self.start_beat.lock().map_err(|e| e.to_string())? = 0.0;
        Ok(())
    }

    pub fn stop(&mut self) -> Result<(), String> {
        self.playing.store(false, Ordering::SeqCst);
        self.synth.lock().map_err(|e| e.to_string())?.all_notes_off();
        Ok(())
    }

    pub fn launch_clip(&mut self, track_id: String, slot_index: u32) -> Result<(), String> {
        let project = self.project.lock().map_err(|e| e.to_string())?;
        let track = project.tracks.iter().find(|t| t.id == track_id);
        let clip = track.and_then(|t| {
            project.slots.get(&t.id).and_then(|slots| {
                slots.get(slot_index as usize).and_then(|c| c.clone())
            })
        });
        drop(project);

        if let Some(clip) = clip {
            self.trigger_clip(track_id, clip)?;
        }
        Ok(())
    }

    pub fn stop_clip(&mut self, _track_id: String, _slot_index: u32) -> Result<(), String> {
        // En el motor nativo, los clips de sesión se detienen liberando notas
        Ok(())
    }

    fn trigger_clip(&mut self, track_id: String, clip: ClipData) -> Result<(), String> {
        match clip.content {
            ClipContentData::Synth { voice } => {
                // Usar el sintetizador con la voz especificada
                let freq = 440.0; // C4 por defecto
                let mut synth = self.synth.lock().map_err(|e| e.to_string())?;
                synth.note_on(60, 0.8); // C4 MIDI note
                drop(synth);
            }
            ClipContentData::Osc { patch } => {
                let rust_patch = self.osc_patch_data_to_rust_patch(&patch);
                {
                    let mut synth = self.synth.lock().map_err(|e| e.to_string())?;
                    synth.set_patch(rust_patch);
                    synth.note_on(60, 0.8);
                }
            }
            ClipContentData::Audio { asset_id } => {
                // Reproducir archivo de audio - pendiente de implementar con rodio o cpal decoder
                let _ = asset_id;
            }
            ClipContentData::Midi { notes, .. } => {
                let mut synth = self.synth.lock().map_err(|e| e.to_string())?;
                for note in notes {
                    if !note.muted {
                        synth.note_on(note.pitch, note.velocity as f32);
                    }
                }
            }
        }
        Ok(())
    }

    fn osc_patch_data_to_rust_patch(&self, data: &OscPatchData) -> OscPatch {
        let mut oscillators = [OscillatorPart::default(); 4];
        for (i, op) in data.oscillators.iter().enumerate().take(4) {
            oscillators[i] = OscillatorPart {
                on: op.on,
                wave: match op.wave.as_str() {
                    "sine" => Waveform::Sine,
                    "triangle" => Waveform::Triangle,
                    "sawtooth" => Waveform::Sawtooth,
                    "square" => Waveform::Square,
                    _ => Waveform::Sine,
                },
                octave: op.octave as f32,
                detune: op.detune as f32,
                level: op.level as f32,
            };
        }
        OscPatch {
            oscillators,
            fm: data.fm as f32,
            cutoff: data.cutoff as f32,
            resonance: data.resonance as f32,
            filter_env: data.filter_env as f32,
            attack: data.attack as f32,
            decay: data.decay as f32,
            sustain: data.sustain as f32,
            release: data.release as f32,
        }
    }

    pub fn set_track_param(&mut self, track_id: String, param: String, value: f64) -> Result<(), String> {
        let mut mixer = self.mixer.lock().map_err(|e| e.to_string())?;
        match param.as_str() {
            "volume" => mixer.set_track_volume(&track_id, value as f32),
            "pan" => mixer.set_track_pan(&track_id, value as f32),
            _ => {}
        }
        Ok(())
    }

    pub fn set_master_volume(&mut self, value: f64) -> Result<(), String> {
        let mut mixer = self.mixer.lock().map_err(|e| e.to_string())?;
        mixer.set_master_volume(value as f32);
        Ok(())
    }

    pub fn add_effect(&mut self, track_id: String, r#type: String) -> Result<String, String> {
        let mut mixer = self.mixer.lock().map_err(|e| e.to_string())?;
        let effect_type = EffectType::from_str(&r#type)
            .ok_or_else(|| format("Efecto desconocido: {}", r#type))?;
        let id = Uuid::new_v4().to_string();
        let fx = EffectInstance::new(id.clone(), effect_type);
        mixer.add_effect_to_track(&track_id, fx);
        Ok(id)
    }

    pub fn remove_effect(&mut self, track_id: String, effect_id: String) -> Result<(), String> {
        let mut mixer = self.mixer.lock().map_err(|e| e.to_string())?;
        mixer.remove_effect_from_track(&track_id, &effect_id);
        Ok(())
    }

    pub fn set_effect_param(&mut self, track_id: String, effect_id: String, param_id: String, value: f64) -> Result<(), String> {
        let mut mixer = self.mixer.lock().map_err(|e| e.to_string())?;
        mixer.set_track_effect_param(&track_id, &effect_id, &param_id, value as f32);
        Ok(())
    }

    pub fn set_effect_enabled(&mut self, track_id: String, effect_id: String, enabled: bool) -> Result<(), String> {
        let mut mixer = self.mixer.lock().map_err(|e| e.to_string())?;
        mixer.set_track_effect_enabled(&track_id, &effect_id, enabled);
        Ok(())
    }

    pub fn set_metronome(&mut self, enabled: bool) -> Result<(), String> {
        self.metronome.store(enabled, Ordering::SeqCst);
        Ok(())
    }

    pub fn set_track_mute(&mut self, track_id: String, muted: bool) -> Result<(), String> {
        let mut mixer = self.mixer.lock().map_err(|e| e.to_string())?;
        mixer.set_track_mute(&track_id, muted);
        Ok(())
    }

    pub fn set_track_solo(&mut self, track_id: String, solo: bool) -> Result<(), String> {
        let mut mixer = self.mixer.lock().map_err(|e| e.to_string())?;
        mixer.set_track_solo(&track_id, solo);
        Ok(())
    }

    pub fn set_automation_lane(
        &mut self,
        track_id: String,
        device_id: String,
        param_id: String,
        points: Vec<AutomationPointData>,
    ) -> Result<(), String> {
        // Guardar en el proyecto (la automatización se lee durante el render)
        let mut project = self.project.lock().map_err(|e| e.to_string())?;
        if let Some(ref mut proj) = *project {
            // Buscar si ya existe
            if let Some(lane) = proj.automation.iter_mut().find(|l| {
                l.track_id == track_id && l.device_id == device_id && l.param_id == param_id
            }) {
                lane.points = points.into_iter().map(|p| AutomationPointData {
                    beat: p.beat,
                    value: p.value,
                }).collect();
            } else {
                proj.automation.push(AutomationLaneData {
                    id: Uuid::new_v4().to_string(),
                    track_id,
                    device_id,
                    param_id,
                    points: points.into_iter().map(|p| AutomationPointData {
                        beat: p.beat,
                        value: p.value,
                    }).collect(),
                });
            }
        }
        Ok(())
    }

    pub fn remove_automation_lane(&mut self, lane_id: String) -> Result<(), String> {
        let mut project = self.project.lock().map_err(|e| e.to_string())?;
        if let Some(ref mut proj) = *project {
            proj.automation.retain(|l| l.id != lane_id);
        }
        Ok(())
    }

    pub fn render_to_wav(&mut self) -> Result<Option<(Vec<u8>, u32)>, String> {
        // Render offline: crear un contexto sin dispositivo de audio
        let project = self.project.lock().map_err(|e| e.to_string())?;
        let proj = project.as_ref().ok_or("No hay proyecto cargado")?;
        
        let sample_rate = 44100u32;
        let end_beat = proj.render_settings.end_beat.unwrap_or(64.0);
        let duration_sec = (end_beat * 60.0) / proj.bpm;
        let total_samples = (duration_sec * sample_rate as f64) as usize;

        let mut mixer = Mixer::new();
        // Reconstruir el mezclador desde el proyecto (similar a load_project)
        // ... (simplificado para el esqueleto)

        drop(project);
        drop(mixer);

        // Generar WAV en memoria
        let wav_data = self.encode_wav(total_samples, sample_rate)?;
        Ok(Some((wav_data, sample_rate)))
    }

    fn encode_wav(&self, total_samples: usize, sample_rate: u32) -> Result<Vec<u8>, String> {
        let num_channels: u16 = 2;
        let bit_depth: u16 = 16;
        let byte_rate = sample_rate * num_channels as u32 * (bit_depth / 8) as u32;
        let block_align = num_channels * (bit_depth / 8);
        let data_size = total_samples * num_channels as usize * (bit_depth / 8) as usize;
        let total_size = 44 + data_size;

        let mut wav = Vec::with_capacity(total_size);

        // RIFF header
        wav.extend_from_slice(b"RIFF");
        wav.extend_from_slice(&(total_size as u32 - 8).to_le_bytes());
        wav.extend_from_slice(b"WAVE");
        wav.extend_from_slice(b"fmt ");
        wav.extend_from_slice(&16u32.to_le_bytes()); // chunk size
        wav.extend_from_slice(&1u16.to_le_bytes()); // format PCM
        wav.extend_from_slice(&num_channels.to_le_bytes());
        wav.extend_from_slice(&sample_rate.to_le_bytes());
        wav.extend_from_slice(&byte_rate.to_le_bytes());
        wav.extend_from_slice(&block_align.to_le_bytes());
        wav.extend_from_slice(&bit_depth.to_le_bytes());
        wav.extend_from_slice(b"data");
        wav.extend_from_slice(&(data_size as u32).to_le_bytes());

        // Generar silencio (o audio real del sintetizador en implementación completa)
        for _ in 0..total_samples {
            let sample: i16 = 0;
            wav.extend_from_slice(&sample.to_le_bytes());
            wav.extend_from_slice(&sample.to_le_bytes());
        }

        Ok(wav)
    }

    pub fn dispose(&mut self) -> Result<(), String> {
        self.stop()?;
        if let Some(stream) = self.stream.take() {
            drop(stream);
        }
        Ok(())
    }
}

impl Default for NativeEngine {
    fn default() -> Self {
        Self::new()
    }
}

impl Drop for NativeEngine {
    fn drop(&mut self) {
        let _ = self.dispose();
    }
}
