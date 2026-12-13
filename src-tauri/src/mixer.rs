//! DooDooDaw - Native mixer module (Phase 2).
//!
//! Mezclador con volumen, pan, mute/solo/arm, sends/returns, grupos y bus master.

use crate::effects::{EffectInstance, EffectType};
use std::collections::HashMap;

/// Estado del mezclador de una pista.
#[derive(Clone, Debug)]
pub struct TrackMixer {
    pub volume: f32,          // 0..2
    pub pan: f32,             // -1..1
    pub muted: bool,
    pub solo: bool,
    pub armed: bool,
    pub sends: HashMap<String, f32>,  // return_track_id -> send amount (0..1)
    pub mono: bool,
    pub phase_invert: bool,
    pub input_monitor: InputMonitor,
}

#[derive(Clone, Debug, PartialEq)]
pub enum InputMonitor {
    Off,
    Auto,
    On,
}

impl Default for TrackMixer {
    fn default() -> Self {
        Self {
            volume: 0.8,
            pan: 0.0,
            muted: false,
            solo: false,
            armed: false,
            sends: HashMap::new(),
            mono: false,
            phase_invert: false,
            input_monitor: InputMonitor::Off,
        }
    }
}

/// Una pista con su cadena de efectos y mezclador.
pub struct Track {
    pub id: String,
    pub name: String,
    pub track_type: TrackType,
    pub color: String,
    pub mixer: TrackMixer,
    pub devices: Vec<EffectInstance>,
    pub output_to: Option<String>,  // track id o None = master
    pub group_id: Option<String>,
}

#[derive(Clone, Debug, PartialEq)]
pub enum TrackType {
    Audio,
    Midi,
    Instrument,
    Group,
    Return,
    Master,
}

impl Track {
    pub fn new(id: String, name: String, track_type: TrackType, color: String) -> Self {
        Self {
            id,
            name,
            track_type,
            color,
            mixer: TrackMixer::default(),
            devices: Vec::new(),
            output_to: None,
            group_id: None,
        }
    }

    pub fn add_effect(&mut self, effect: EffectInstance) {
        self.devices.push(effect);
    }

    pub fn remove_effect(&mut self, effect_id: &str) {
        self.devices.retain(|d| d.id != effect_id);
    }

    pub fn set_param(&mut self, effect_id: &str, param_id: &str, value: f32) {
        if let Some(fx) = self.devices.iter_mut().find(|d| d.id == effect_id) {
            fx.set_param(param_id, value);
        }
    }

    pub fn set_enabled(&mut self, effect_id: &str, enabled: bool) {
        if let Some(fx) = self.devices.iter_mut().find(|d| d.id == effect_id) {
            fx.enabled = enabled;
        }
    }

    pub fn process_stereo(&mut self, input_left: f32, input_right: f32, sample_rate: f32) -> (f32, f32) {
        let mut left = input_left;
        let mut right = input_right;

        // Aplicar cadena de efectos insert
        for fx in &mut self.devices {
            let (l, r) = fx.process_stereo(left, right, sample_rate);
            left = l;
            right = r;
        }

        // Aplicar volumen y pan
        let volume = if self.mixer.muted { 0.0 } else { self.mixer.volume };
        let pan = self.mixer.pan.clamp(-1.0, 1.0);
        let phase_invert = if self.mixer.phase_invert { -1.0 } else { 1.0 };

        // Pan constante de potencia (constant-power panning)
        let angle = (pan + 1.0) * PI / 4.0;
        let left_gain = angle.cos() * volume * phase_invert;
        let right_gain = angle.sin() * volume * phase_invert;

        (left * left_gain, right * right_gain)
    }
}

/// Grupo de pistas (folder/bus).
pub struct TrackGroup {
    pub id: String,
    pub name: String,
    pub color: String,
    pub track_ids: Vec<String>,
    pub mixer: TrackMixer,
    pub devices: Vec<EffectInstance>,
    pub collapsed: bool,
}

/// Mezclador maestro con efectos master y ceiling limiter.
pub struct MasterBus {
    pub volume: f32,
    pub devices: Vec<EffectInstance>,
    pub ceiling_db: f32,
}

impl MasterBus {
    pub fn new() -> Self {
        Self {
            volume: 0.85,
            devices: Vec::new(),
            ceiling_db: -1.0,
        }
    }

    pub fn process_stereo(&mut self, left: f32, right: f32, sample_rate: f32) -> (f32, f32) {
        let mut left = left * self.volume;
        let mut right = right * self.volume;

        for fx in &mut self.devices {
            let (l, r) = fx.process_stereo(left, right, sample_rate);
            left = l;
            right = r;
        }

        // Limiter de techo (simple soft clip al ceiling)
        let ceiling = db_to_gain(self.ceiling_db);
        let max_peak = left.abs().max(right.abs());
        if max_peak > ceiling {
            let reduction = ceiling / max_peak;
            (left * reduction, right * reduction)
        } else {
            (left, right)
        }
    }
}

fn db_to_gain(db: f32) -> f32 {
    10.0_f32.powf(db / 20.0)
}

/// Mezclador completo: pistas, returns, grupos, master.
pub struct Mixer {
    pub tracks: HashMap<String, Track>,
    pub return_tracks: HashMap<String, Track>,
    pub groups: HashMap<String, TrackGroup>,
    pub master: MasterBus,
    pub send_routings: HashMap<String, SendRouting>,  // id -> routing
}

#[derive(Clone, Debug)]
pub struct SendRouting {
    pub id: String,
    pub source_track_id: String,
    pub return_track_id: String,
    pub amount: f32,
}

impl Mixer {
    pub fn new() -> Self {
        Self {
            tracks: HashMap::new(),
            return_tracks: HashMap::new(),
            groups: HashMap::new(),
            master: MasterBus::new(),
            send_routings: HashMap::new(),
        }
    }

    pub fn add_track(&mut self, track: Track) {
        self.tracks.insert(track.id.clone(), track);
    }

    pub fn add_return_track(&mut self, track: Track) {
        self.return_tracks.insert(track.id.clone(), track);
    }

    pub fn add_send_routing(&mut self, routing: SendRouting) {
        self.send_routings.insert(routing.id.clone(), routing);
    }

    /// Obtener referencia mutable a una pista.
    pub fn get_track_mut(&mut self, id: &str) -> Option<&mut Track> {
        self.tracks.get_mut(id)
    }

    /// Procesar todas las pistas y devolver mezcla estéreo master.
    /// Devuelve (left, right) del bus master.
    pub fn render_stereo(&mut self, sample_rate: f32) -> (f32, f32) {
        // Primero, procesar cada pista con sus efectos
        let mut track_outputs: HashMap<String, (f32, f32)> = HashMap::new();

        for (id, track) in &mut self.tracks {
            // Las pistas sin entrada de audio generan silencio (los sintetizadores
            // se agregan desde el motor principal, no aquí)
            let (l, r) = track.process_stereo(0.0, 0.0, sample_rate);
            track_outputs.insert(id.clone(), (l, r));
        }

        // Aplicar sends a return tracks
        for (id, rt) in &mut self.return_tracks {
            let mut sum_l = 0.0f32;
            let mut sum_r = 0.0f32;
            for routing in self.send_routings.values() {
                if routing.return_track_id == id {
                    if let Some((tl, tr)) = track_outputs.get(&routing.source_track_id) {
                        let send_amt = self.tracks.get(&routing.source_track_id)
                            .map(|t| t.mixer.sends.get(&id).copied().unwrap_or(0.0))
                            .unwrap_or(0.0)
                            * routing.amount;
                        sum_l += tl * send_amt;
                        sum_r += tr * send_amt;
                    }
                }
            }
            // Procesar el return track con sus efectos
            let (l, r) = rt.process_stereo(sum_l, sum_r, sample_rate);
            track_outputs.insert(id.clone(), (l, r));
        }

        // Mezclar todo al master
        let mut master_l = 0.0f32;
        let mut master_r = 0.0f32;

        for (id, track) in &self.tracks {
            if track.output_to.is_none() {
                // Salida directa al master
                if let Some((l, r)) = track_outputs.get(id) {
                    master_l += l;
                    master_r += r;
                }
            }
        }

        // Procesar master bus
        self.master.process_stereo(master_l, master_r, sample_rate)
    }

    pub fn set_track_volume(&mut self, track_id: &str, value: f32) {
        if let Some(t) = self.tracks.get_mut(track_id) {
            t.mixer.volume = value.clamp(0.0, 2.0);
        }
    }

    pub fn set_track_pan(&mut self, track_id: &str, value: f32) {
        if let Some(t) = self.tracks.get_mut(track_id) {
            t.mixer.pan = value.clamp(-1.0, 1.0);
        }
    }

    pub fn set_track_mute(&mut self, track_id: &str, muted: bool) {
        if let Some(t) = self.tracks.get_mut(track_id) {
            t.mixer.muted = muted;
        }
    }

    pub fn set_track_solo(&mut self, track_id: &str, solo: bool) {
        if let Some(t) = self.tracks.get_mut(track_id) {
            t.mixer.solo = solo;
        }
    }

    pub fn set_master_volume(&mut self, value: f32) {
        self.master.volume = value.clamp(0.0, 2.0);
    }

    pub fn add_effect_to_track(&mut self, track_id: &str, effect: EffectInstance) {
        if let Some(t) = self.tracks.get_mut(track_id) {
            t.add_effect(effect);
        }
    }

    pub fn remove_effect_from_track(&mut self, track_id: &str, effect_id: &str) {
        if let Some(t) = self.tracks.get_mut(track_id) {
            t.remove_effect(effect_id);
        }
    }

    pub fn set_track_effect_param(&mut self, track_id: &str, effect_id: &str, param_id: &str, value: f32) {
        if let Some(t) = self.tracks.get_mut(track_id) {
            t.set_param(effect_id, param_id, value);
        }
    }

    pub fn set_track_effect_enabled(&mut self, track_id: &str, effect_id: &str, enabled: bool) {
        if let Some(t) = self.tracks.get_mut(track_id) {
            t.set_enabled(effect_id, enabled);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_mixer_add_track() {
        let mut mixer = Mixer::new();
        let track = Track::new("t1".into(), "Test".into(), TrackType::Instrument, "#ff0000".into());
        mixer.add_track(track);
        assert!(mixer.tracks.contains_key("t1"));
    }

    #[test]
    fn test_master_volume() {
        let mut mixer = Mixer::new();
        mixer.set_master_volume(0.5);
        assert_eq!(mixer.master.volume, 0.5);
    }

    #[test]
    fn test_track_mute_solo() {
        let mut mixer = Mixer::new();
        mixer.add_track(Track::new("t1".into(), "T1".into(), TrackType::Instrument, "#ff0000".into()));
        mixer.set_track_mute("t1", true);
        assert!(mixer.tracks.get("t1").unwrap().mixer.muted);
        mixer.set_track_solo("t1", true);
        assert!(mixer.tracks.get("t1").unwrap().mixer.solo);
    }
}
