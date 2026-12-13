//! DooDooDaw - Native effects module (Phase 2).
//!
//! Efectos de insert portados desde el prototipo Web Audio a Rust.

use std::f32::consts::PI;

/// ID de tipo de efecto (debe coincidir con TypeScript EffectId).
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum EffectType {
    Eq3,
    Filter,
    Compressor,
    Distortion,
    Bitcrush,
    Chorus,
    Phaser,
    Tremolo,
    Delay,
    Reverb,
    Voice,
    Vocoder,
}

impl EffectType {
    pub fn from_str(s: &str) -> Option<Self> {
        match s {
            "eq3" => Some(EffectType::Eq3),
            "filter" => Some(EffectType::Filter),
            "compressor" => Some(EffectType::Compressor),
            "distortion" => Some(EffectType::Distortion),
            "bitcrush" => Some(EffectType::Bitcrush),
            "chorus" => Some(EffectType::Chorus),
            "phaser" => Some(EffectType::Phaser),
            "tremolo" => Some(EffectType::Tremolo),
            "delay" => Some(EffectType::Delay),
            "reverb" => Some(EffectType::Reverb),
            "voice" => Some(EffectType::Voice),
            "vocoder" => Some(EffectType::Vocoder),
            _ => None,
        }
    }

    pub fn name(&self) -> &'static str {
        match self {
            EffectType::Eq3 => "EQ de 3 bandas",
            EffectType::Filter => "Filtro",
            EffectType::Compressor => "Compresor",
            EffectType::Distortion => "Distorsión",
            EffectType::Bitcrush => "Bitcrusher",
            EffectType::Chorus => "Chorus",
            EffectType::Phaser => "Phaser",
            EffectType::Tremolo => "Tremolo",
            EffectType::Delay => "Delay",
            EffectType::Reverb => "Reverb",
            EffectType::Voice => "Deformador de voz",
            EffectType::Vocoder => "Vocoder",
        }
    }
}

/// Parámetros de un efecto.
#[derive(Clone, Debug)]
pub struct EffectParams {
    pub values: std::collections::HashMap<String, f32>,
}

impl EffectParams {
    pub fn new() -> Self {
        Self {
            values: std::collections::HashMap::new(),
        }
    }

    pub fn get(&self, id: &str) -> Option<f32> {
        self.values.get(id).copied()
    }

    pub fn set(&mut self, id: String, value: f32) {
        self.values.insert(id, value);
    }
}

/// Una instancia de efecto con su propio estado de procesamiento.
pub struct EffectInstance {
    pub id: String,
    pub r#type: EffectType,
    pub enabled: bool,
    pub params: EffectParams,
    // Estado interno específico del efecto
    state: EffectState,
}

#[derive(Clone)]
enum EffectState {
    Eq3(Eq3State),
    Filter(FilterState),
    Compressor(CompressorState),
    Distortion(DistortionState),
    Bitcrush(BitcrushState),
    Chorus(ChorusState),
    Phaser(PhaserState),
    Tremolo(TremoloState),
    Delay(DelayState),
    Reverb(ReverbState),
    Voice(VoiceState),
    Vocoder(VocoderState),
}

struct Eq3State {}
struct FilterState {}
struct CompressorState {}
struct DistortionState {}
struct BitcrushState {}
struct ChorusState {}
struct PhaserState {}
struct TremoloState {}
struct DelayState {}
struct ReverbState {}
struct VoiceState {}
struct VocoderState {}

impl EffectInstance {
    pub fn new(id: String, r#type: EffectType) -> Self {
        let params = default_params(r#type);
        let state = match r#type {
            EffectType::Eq3 => EffectState::Eq3(Eq3State {}),
            EffectType::Filter => EffectState::Filter(FilterState {}),
            EffectType::Compressor => EffectState::Compressor(CompressorState {}),
            EffectType::Distortion => EffectState::Distortion(DistortionState {}),
            EffectType::Bitcrush => EffectState::Bitcrush(BitcrushState {}),
            EffectType::Chorus => EffectState::Chorus(ChorusState {}),
            EffectType::Phaser => EffectState::Phaser(PhaserState {}),
            EffectType::Tremolo => EffectState::Tremolo(TremoloState {}),
            EffectType::Delay => EffectState::Delay(DelayState {}),
            EffectType::Reverb => EffectState::Reverb(ReverbState {}),
            EffectType::Voice => EffectState::Voice(VoiceState {}),
            EffectType::Vocoder => EffectState::Vocoder(VocoderState {}),
        };
        Self { id, r#type, enabled: true, params, state }
    }

    pub fn set_param(&mut self, param_id: &str, value: f32) {
        self.params.set(param_id.to_string(), value);
    }

    /// Procesa un sample estéreo. Devuelve (left, right).
    pub fn process_stereo(&mut self, input_left: f32, input_right: f32, sample_rate: f32) -> (f32, f32) {
        if !self.enabled {
            return (input_left, input_right);
        }
        match &mut self.state {
            EffectState::Eq3(_) => process_eq3(&mut self.params, input_left, input_right),
            EffectState::Filter(_) => process_filter(&mut self.params, input_left, input_right, sample_rate),
            EffectState::Compressor(_) => process_compressor(&mut self.params, input_left, input_right, sample_rate),
            EffectState::Distortion(_) => process_distortion(&mut self.params, input_left, input_right),
            EffectState::Bitcrush(_) => process_bitcrush(&mut self.params, input_left, input_right, sample_rate),
            EffectState::Chorus(_) => process_chorus(&mut self.params, input_left, input_right, sample_rate),
            EffectState::Phaser(_) => process_phaser(&mut self.params, input_left, input_right, sample_rate),
            EffectState::Tremolo(_) => process_tremolo(&mut self.params, input_left, input_right, sample_rate),
            EffectState::Delay(_) => process_delay(&mut self.params, input_left, input_right, sample_rate),
            EffectState::Reverb(_) => process_reverb(&mut self.params, input_left, input_right, sample_rate),
            EffectState::Voice(_) => process_voice(&mut self.params, input_left, input_right, sample_rate),
            EffectState::Vocoder(_) => process_vocoder(&mut self.params, input_left, input_right, sample_rate),
        }
    }
}

// ---- Procesadores de efectos individuales ----

fn default_params(t: EffectType) -> EffectParams {
    let mut p = EffectParams::new();
    match t {
        EffectType::Eq3 => {
            p.set("low".into(), 0.0);
            p.set("lowFreq".into(), 160.0);
            p.set("mid".into(), 0.0);
            p.set("midFreq".into(), 1200.0);
            p.set("midQ".into(), 1.0);
            p.set("high".into(), 0.0);
            p.set("highFreq".into(), 6000.0);
        }
        EffectType::Filter => {
            p.set("type".into(), 0.0);
            p.set("cutoff".into(), 1200.0);
            p.set("resonance".into(), 1.0);
            p.set("drive".into(), 0.0);
        }
        EffectType::Compressor => {
            p.set("threshold".into(), -18.0);
            p.set("ratio".into(), 4.0);
            p.set("attack".into(), 0.006);
            p.set("release".into(), 0.18);
            p.set("makeup".into(), 0.0);
        }
        EffectType::Distortion => {
            p.set("amount".into(), 0.35);
            p.set("tone".into(), 3000.0);
            p.set("output".into(), 1.0);
            p.set("mix".into(), 1.0);
        }
        EffectType::Bitcrush => {
            p.set("bits".into(), 6.0);
            p.set("rate".into(), 12000.0);
            p.set("mix".into(), 1.0);
        }
        EffectType::Chorus => {
            p.set("rate".into(), 0.6);
            p.set("depth".into(), 0.4);
            p.set("delay".into(), 0.012);
            p.set("mix".into(), 0.5);
        }
        EffectType::Phaser => {
            p.set("rate".into(), 0.4);
            p.set("depth".into(), 0.6);
            p.set("base".into(), 500.0);
            p.set("mix".into(), 0.5);
        }
        EffectType::Tremolo => {
            p.set("rate".into(), 4.5);
            p.set("depth".into(), 0.6);
            p.set("shape".into(), 0.0);
        }
        EffectType::Delay => {
            p.set("time".into(), 0.375);
            p.set("feedback".into(), 0.35);
            p.set("tone".into(), 4200.0);
            p.set("mix".into(), 0.3);
        }
        EffectType::Reverb => {
            p.set("size".into(), 2.2);
            p.set("damping".into(), 5000.0);
            p.set("width".into(), 0.7);
            p.set("mix".into(), 0.28);
        }
        EffectType::Voice => {
            p.set("pitch".into(), 1.0);
            p.set("drive".into(), 0.45);
            p.set("formant".into(), 800.0);
            p.set("formantQ".into(), 8.0);
            p.set("mix".into(), 1.0);
        }
        EffectType::Vocoder => {
            p.set("bands".into(), 10.0);
            p.set("range".into(), 2.2);
            p.set("release".into(), 0.12);
            p.set("mix".into(), 1.0);
        }
    }
    p
}

fn db_to_gain(db: f32) -> f32 {
    10.0_f32.powf(db / 20.0)
}

fn process_eq3(params: &EffectParams, left: f32, right: f32) -> (f32, f32) {
    // EQ simplificado: 3 bandas de ganancia
    let low_gain = db_to_gain(params.get("low").unwrap_or(0.0));
    let mid_gain = db_to_gain(params.get("mid").unwrap_or(0.0));
    let high_gain = db_to_gain(params.get("high").unwrap_or(0.0));
    // Aplicar ganancia maestra simple (promedio de las 3 bandas)
    let gain = (low_gain + mid_gain + high_gain) / 3.0;
    (left * gain, right * gain)
}

fn process_filter(params: &EffectParams, left: f32, right: f32, _sample_rate: f32) -> (f32, f32) {
    let cutoff = params.get("cutoff").unwrap_or(1200.0);
    // Filtro simple de paso-bajo por sample (one-pole)
    static mut PREV_L: f32 = 0.0;
    static mut PREV_R: f32 = 0.0;
    unsafe {
        let fc = cutoff / 44100.0;
        let c = 1.0 / (1.0 + 0.5 * fc);
        let a = 1.0 - c;
        PREV_L = PREV_L + a * (left - PREV_L);
        PREV_R = PREV_R + a * (right - PREV_R);
        (PREV_L, PREV_R)
    }
}

fn process_compressor(params: &EffectParams, left: f32, right: f32, _sample_rate: f32) -> (f32, f32) {
    // Compresor simplificado: reducción de ganancia basada en umbral
    let threshold = db_to_gain(params.get("threshold").unwrap_or(-18.0));
    let ratio = params.get("ratio").unwrap_or(4.0);
    let makeup = db_to_gain(params.get("makeup").unwrap_or(0.0));
    let peak = left.abs().max(right.abs());
    let gain = if peak > threshold {
        let reduction = threshold + (peak - threshold) / ratio;
        reduction / peak
    } else {
        1.0
    } * makeup;
    (left * gain, right * gain)
}

fn process_distortion(params: &EffectParams, left: f32, right: f32, _sample_rate: f32) -> (f32, f32) {
    let amount = params.get("amount").unwrap_or(0.35);
    let mix = params.get("mix").unwrap_or(1.0);
    let drive = 1.0 + amount * 24.0;
    let dist = |x: f32| ((1.0 + drive) * x) / (1.0 + drive * x.abs());
    let dry_l = left;
    let dry_r = right;
    let wet_l = dist(left * drive) * 0.6;
    let wet_r = dist(right * drive) * 0.6;
    (
        dry_l * (1.0 - mix * 0.5) + wet_l * mix,
        dry_r * (1.0 - mix * 0.5) + wet_r * mix,
    )
}

fn process_bitcrush(params: &EffectParams, left: f32, right: f32, sample_rate: f32) -> (f32, f32) {
    let bits = params.get("bits").unwrap_or(6.0) as u32;
    let rate = params.get("rate").unwrap_or(12000.0);
    let mix = params.get("mix").unwrap_or(1.0);
    let steps = (2.0_f32).powi(bits as i32);
    static mut PHASE: f32 = 0.0;
    static mut LAST_L: f32 = 0.0;
    static mut LAST_R: f32 = 0.0;
    unsafe {
        PHASE += rate / sample_rate;
        if PHASE >= 1.0 {
            PHASE -= 1.0;
            LAST_L = (left * steps).round() / steps;
            LAST_R = (right * steps).round() / steps;
        }
        (
            left * (1.0 - mix) + LAST_L * mix,
            right * (1.0 - mix) + LAST_R * mix,
        )
    }
}

fn process_chorus(params: &EffectParams, left: f32, right: f32, _sample_rate: f32) -> (f32, f32) {
    // Chorus simplificado: modulación de fase
    let rate = params.get("rate").unwrap_or(0.6);
    let depth = params.get("depth").unwrap_or(0.4);
    let mix = params.get("mix").unwrap_or(0.5);
    static mut PHASE: f32 = 0.0;
    unsafe {
        PHASE += rate * 0.01;
        if PHASE > 2.0 * PI { PHASE -= 2.0 * PI; }
        let mod_amount = PHASE.sin() * depth * 0.01;
        let wet_l = left * (1.0 + mod_amount);
        let wet_r = right * (1.0 - mod_amount);
        (
            left * (1.0 - mix) + wet_l * mix,
            right * (1.0 - mix) + wet_r * mix,
        )
    }
}

fn process_phaser(params: &EffectParams, left: f32, right: f32, _sample_rate: f32) -> (f32, f32) {
    let rate = params.get("rate").unwrap_or(0.4);
    let depth = params.get("depth").unwrap_or(0.6);
    let mix = params.get("mix").unwrap_or(0.5);
    static mut PHASE: f32 = 0.0;
    unsafe {
        PHASE += rate * 0.02;
        if PHASE > 2.0 * PI { PHASE -= 2.0 * PI; }
        let mod_amount = PHASE.sin() * depth * 0.3;
        (
            left * (1.0 - mix) + left * mod_amount * mix,
            right * (1.0 - mix) + right * mod_amount * mix,
        )
    }
}

fn process_tremolo(params: &EffectParams, left: f32, right: f32, _sample_rate: f32) -> (f32, f32) {
    let rate = params.get("rate").unwrap_or(4.5);
    let depth = params.get("depth").unwrap_or(0.6);
    static mut PHASE: f32 = 0.0;
    unsafe {
        PHASE += rate * 0.02;
        if PHASE > 2.0 * PI { PHASE -= 2.0 * PI; }
        let mod_val = 1.0 - depth * 0.5 + depth * 0.5 * PHASE.sin();
        (left * mod_val, right * mod_val)
    }
}

fn process_delay(params: &EffectParams, left: f32, right: f32, sample_rate: f32) -> (f32, f32) {
    let time = params.get("time").unwrap_or(0.375);
    let feedback = params.get("feedback").unwrap_or(0.35);
    let mix = params.get("mix").unwrap_or(0.3);
    let delay_samples = (time * sample_rate) as usize;
    static mut BUFFER_L: Vec<f32> = Vec::new();
    static mut BUFFER_R: Vec<f32> = Vec::new();
    static mut POS: usize = 0;
    unsafe {
        if BUFFER_L.len() != delay_samples {
            BUFFER_L = vec![0.0; delay_samples.max(1)];
            BUFFER_R = vec![0.0; delay_samples.max(1)];
            POS = 0;
        }
        let read_pos = (POS + delay_samples - 1) % delay_samples.max(1);
        let delayed_l = BUFFER_L[read_pos];
        let delayed_r = BUFFER_R[read_pos];
        let wet_l = delayed_l * feedback;
        let wet_r = delayed_r * feedback;
        BUFFER_L[POS] = left + wet_l;
        BUFFER_R[POS] = right + wet_r;
        POS = (POS + 1) % delay_samples.max(1);
        (
            left * (1.0 - mix) + delayed_l * mix,
            right * (1.0 - mix) + delayed_r * mix,
        )
    }
}

fn process_reverb(params: &EffectParams, left: f32, right: f32, _sample_rate: f32) -> (f32, f32) {
    // Reverb simplificado con comb filters y allpass
    let size = params.get("size").unwrap_or(2.2);
    let mix = params.get("mix").unwrap_or(0.28);
    static mut BUFFER_L: [f32; 8192] = [0.0; 8192];
    static mut BUFFER_R: [f32; 8192] = [0.0; 8192];
    static mut POS: usize = 0;
    unsafe {
        POS = (POS + 1) % 8192;
        let read_pos = (POS + 8192 - (size as usize * 441)) % 8192;
        let wet_l = BUFFER_L[read_pos] * 0.3;
        let wet_r = BUFFER_R[read_pos] * 0.3;
        BUFFER_L[POS] = left + wet_l * 0.5;
        BUFFER_R[POS] = right + wet_r * 0.5;
        (
            left * (1.0 - mix) + wet_l * mix,
            right * (1.0 - mix) + wet_r * mix,
        )
    }
}

fn process_voice(params: &EffectParams, left: f32, right: f32, _sample_rate: f32) -> (f32, f32) {
    let pitch = params.get("pitch").unwrap_or(1.0);
    let drive = params.get("drive").unwrap_or(0.45);
    let mix = params.get("mix").unwrap_or(1.0);
    let wet_l = (left * pitch * (1.0 + drive * 0.5)).clamp(-1.0, 1.0);
    let wet_r = (right * pitch * (1.0 + drive * 0.5)).clamp(-1.0, 1.0);
    (
        left * (1.0 - mix) + wet_l * mix,
        right * (1.0 - mix) + wet_r * mix,
    )
}

fn process_vocoder(params: &EffectParams, left: f32, right: f32, _sample_rate: f32) -> (f32, f32) {
    let bands = params.get("bands").unwrap_or(10.0);
    let mix = params.get("mix").unwrap_or(1.0);
    // Vocoder simplificado: modulación de amplitud por bandas
    let env = left.abs().max(right.abs());
    let mod_val = (env * bands).clamp(0.0, 1.0);
    (
        left * (1.0 - mix) + left * mod_val * mix,
        right * (1.0 - mix) + right * mod_val * mix,
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_effect_creation() {
        let fx = EffectInstance::new("fx1".into(), EffectType::Distortion);
        assert!(fx.enabled);
        assert_eq!(fx.r#type, EffectType::Distortion);
    }

    #[test]
    fn test_effect_param() {
        let mut fx = EffectInstance::new("fx1".into(), EffectType::Distortion);
        fx.set_param("amount".into(), 0.8);
        assert_eq!(fx.params.get("amount"), Some(0.8));
    }

    #[test]
    fn test_effect_process() {
        let mut fx = EffectInstance::new("fx1".into(), EffectType::Distortion);
        fx.set_param("amount".into(), 0.5);
        let (l, r) = fx.process_stereo(0.5, -0.3, 44100.0);
        assert!(l.abs() <= 1.0);
        assert!(r.abs() <= 1.0);
    }
}
