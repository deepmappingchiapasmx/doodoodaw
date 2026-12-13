//! DooDooDaw - Native synthesizer module (Phase 2).
//!
//! Osciladores, envolventes ADSR y filtros portados desde el prototipo
//! Web Audio a Rust + cpal para audio de baja latencia.

use std::f32::consts::PI;

/// Forma de onda del oscilador.
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Waveform {
    Sine,
    Triangle,
    Sawtooth,
    Square,
}

impl Waveform {
    pub fn sample(&self, phase: f32) -> f32 {
        match self {
            Waveform::Sine => (phase * 2.0 * PI).sin(),
            Waveform::Triangle => {
                let x = phase % 2.0;
                if x < 1.0 { 2.0 * x - 1.0 } else { 1.0 - 2.0 * (x - 1.0) }
            }
            Waveform::Sawtooth => 2.0 * (phase - 0.5),
            Waveform::Square => if phase < 0.5 { 1.0 } else { -1.0 },
        }
    }
}

/// Un oscilador individual con fase acumulativa.
pub struct Oscillator {
    pub waveform: Waveform,
    pub frequency: f32,
    pub detune_cents: f32,
    pub level: f32,
    pub phase: f32,
    pub sample_rate: f32,
}

impl Oscillator {
    pub fn new(sample_rate: f32) -> Self {
        Self {
            waveform: Waveform::Sawtooth,
            frequency: 440.0,
            detune_cents: 0.0,
            level: 0.85,
            phase: 0.0,
            sample_rate,
        }
    }

    pub fn set_frequency(&mut self, freq: f32) {
        self.frequency = freq;
    }

    pub fn set_detune(&mut self, cents: f32) {
        self.detune_cents = cents;
    }

    pub fn set_level(&mut self, level: f32) {
        self.level = level.clamp(0.0, 1.0);
    }

    /// Genera el siguiente sample y avanza la fase.
    pub fn next(&mut self) -> f32 {
        // Convertir cents a ratio de frecuencia: 2^(cents/1200)
        let detune_ratio = 2.0_f32.powf(self.detune_cents / 1200.0);
        let freq = self.frequency * detune_ratio;
        let phase_increment = freq / self.sample_rate;

        let sample = self.waveform.sample(self.phase) * self.level;
        self.phase += phase_increment;
        if self.phase >= 1.0 {
            self.phase -= 1.0;
        }
        sample
    }

    pub fn reset(&mut self) {
        self.phase = 0.0;
    }
}

/// Envolvente ADSR.
pub struct Envelope {
    pub attack_sec: f32,
    pub decay_sec: f32,
    pub sustain_level: f32,
    pub release_sec: f32,
    pub sample_rate: f32,

    state: EnvelopeState,
    time: f32,
    peak: f32,
}

#[derive(Clone, Copy, PartialEq)]
enum EnvelopeState {
    Idle,
    Attack,
    Decay,
    Sustain,
    Release,
    Finished,
}

impl Envelope {
    pub fn new(sample_rate: f32) -> Self {
        Self {
            attack_sec: 0.008,
            decay_sec: 0.22,
            sustain_level: 0.55,
            release_sec: 0.18,
            sample_rate,
            state: EnvelopeState::Idle,
            time: 0.0,
            peak: 1.0,
        }
    }

    pub fn note_on(&mut self) {
        self.state = EnvelopeState::Attack;
        self.time = 0.0;
        self.peak = 1.0;
    }

    pub fn note_off(&mut self) {
        if self.state != EnvelopeState::Finished {
            self.state = EnvelopeState::Release;
            self.time = 0.0;
        }
    }

    /// Genera el siguiente valor de la envolvente (0.0 a 1.0).
    pub fn next(&mut self) -> f32 {
        let dt = 1.0 / self.sample_rate;
        self.time += dt;

        let value = match self.state {
            EnvelopeState::Idle => 0.0,
            EnvelopeState::Attack => {
                if self.time >= self.attack_sec {
                    self.state = EnvelopeState::Decay;
                    self.time = 0.0;
                    1.0
                } else {
                    self.time / self.attack_sec
                }
            }
            EnvelopeState::Decay => {
                if self.time >= self.decay_sec {
                    self.state = EnvelopeState::Sustain;
                    self.time = 0.0;
                    self.sustain_level
                } else {
                    1.0 - (1.0 - self.sustain_level) * (self.time / self.decay_sec)
                }
            }
            EnvelopeState::Sustain => self.sustain_level,
            EnvelopeState::Release => {
                if self.time >= self.release_sec {
                    self.state = EnvelopeState::Finished;
                    0.0
                } else {
                    self.sustain_level * (1.0 - self.time / self.release_sec)
                }
            }
            EnvelopeState::Finished => 0.0,
        };
        value
    }

    pub fn is_finished(&self) -> bool {
        self.state == EnvelopeState::Finished
    }
}

/// Filtro pasa-bajo de un solo polo (one-pole lowpass).
pub struct LowpassFilter {
    sample_rate: f32,
    cutoff: f32,
    resonance: f32,
    prev: f32,
}

impl LowpassFilter {
    pub fn new(sample_rate: f32) -> Self {
        Self {
            sample_rate,
            cutoff: 1400.0,
            resonance: 1.0,
            prev: 0.0,
        }
    }

    pub fn set_cutoff(&mut self, hz: f32) {
        self.cutoff = hz.clamp(20.0, 20000.0);
    }

    pub fn set_resonance(&mut self, q: f32) {
        self.resonance = q.clamp(0.1, 10.0);
    }

    pub fn process(&mut self, input: f32) -> f32 {
        // Filtro de un solo polo simplificado con resonancia básica
        let fc = self.cutoff / self.sample_rate;
        let c = 1.0 / (1.0 + 0.5 * fc); // coeficiente simplificado
        let a = 1.0 - c;
        let out = self.prev + a * (input - self.prev);
        self.prev = out;
        out
    }
}

/// Parche del oscilador (hasta 4 osciladores, filtro, FM, envolvente).
#[derive(Clone)]
pub struct OscPatch {
    pub oscillators: [OscillatorPart; 4],
    pub fm: f32,
    pub cutoff: f32,
    pub resonance: f32,
    pub filter_env: f32,
    pub attack: f32,
    pub decay: f32,
    pub sustain: f32,
    pub release: f32,
}

#[derive(Clone)]
pub struct OscillatorPart {
    pub on: bool,
    pub wave: Waveform,
    pub octave: f32,
    pub detune: f32,
    pub level: f32,
}

impl Default for OscillatorPart {
    fn default() -> Self {
        Self {
            on: false,
            wave: Waveform::Sine,
            octave: 0.0,
            detune: 0.0,
            level: 0.0,
        }
    }
}

impl Default for OscPatch {
    fn default() -> Self {
        Self {
            oscillators: [
                OscillatorPart {
                    on: true,
                    wave: Waveform::Sawtooth,
                    octave: 0.0,
                    detune: 0.0,
                    level: 0.85,
                },
                OscillatorPart::default(),
                OscillatorPart::default(),
                OscillatorPart::default(),
            ],
            fm: 0.0,
            cutoff: 1400.0,
            resonance: 1.0,
            filter_env: 0.25,
            attack: 0.008,
            decay: 0.22,
            sustain: 0.55,
            release: 0.18,
        }
    }
}

/// Un parche instanciado con osciladores, envolvente y filtro listos para renderizar.
pub struct InstrumentVoice {
    pub osc: [Oscillator; 4],
    pub envelope: Envelope,
    pub filter: LowpassFilter,
    pub patch: OscPatch,
    pub active: bool,
    pub fm_mod: f32,
}

impl InstrumentVoice {
    pub fn new(sample_rate: f32, patch: OscPatch) -> Self {
        let mut osc = [
            Oscillator::new(sample_rate),
            Oscillator::new(sample_rate),
            Oscillator::new(sample_rate),
            Oscillator::new(sample_rate),
        ];
        for (i, part) in patch.oscillators.iter().enumerate() {
            if part.on {
                osc[i].waveform = part.wave;
                // Octava: 2^(octave)
                let octave_ratio = 2.0_f32.powf(part.octave);
                osc[i].set_frequency(440.0 * octave_ratio);
                osc[i].set_detune(part.detune);
                osc[i].set_level(part.level);
            }
        }
        let mut envelope = Envelope::new(sample_rate);
        envelope.attack_sec = patch.attack;
        envelope.decay_sec = patch.decay;
        envelope.sustain_level = patch.sustain;
        envelope.release_sec = patch.release;
        let mut filter = LowpassFilter::new(sample_rate);
        filter.set_cutoff(patch.cutoff);
        filter.set_resonance(patch.resonance);

        Self {
            osc,
            envelope,
            filter,
            patch,
            active: false,
            fm_mod: 0.0,
        }
    }

    pub fn note_on(&mut self, base_freq: f32) {
        self.envelope.note_on();
        self.active = true;
        self.fm_mod = 0.0;
        for o in &mut self.osc {
            // Reiniciar fase para ataque limpio
            o.phase = 0.0;
        }
        // Ajustar frecuencias según la nota base
        let ratio = base_freq / 440.0;
        for (i, part) in self.patch.oscillators.iter().enumerate() {
            if part.on {
                let octave_ratio = 2.0_f32.powf(part.octave);
                self.osc[i].set_frequency(440.0 * ratio * octave_ratio);
                self.osc[i].set_detune(part.detune);
                self.osc[i].set_level(part.level);
            }
        }
    }

    pub fn note_off(&mut self) {
        self.envelope.note_off();
    }

    pub fn set_fm_mod(&mut self, amount: f32) {
        self.fm_mod = amount.clamp(0.0, 1.0);
    }

    pub fn next(&mut self) -> f32 {
        if !self.active {
            return 0.0;
        }

        // FM: oscilador 2 modula la frecuencia del oscilador 1
        let fm_amount = self.patch.fm * self.fm_mod;

        let mut sum = 0.0;
        for (i, osc) in self.osc.iter_mut().enumerate() {
            if !self.patch.oscillators[i].on {
                continue;
            }
            let freq_mod = if i == 0 {
                // Oscilador 1 recibe FM del oscilador 2
                osc.frequency * (1.0 + fm_amount * 0.01)
            } else {
                osc.frequency
            };
            // Recalcular incremento de fase con modulación
            let detune_ratio = 2.0_f32.powf(osc.detune_cents / 1200.0);
            let freq = freq_mod * detune_ratio;
            let phase_increment = freq / osc.sample_rate;
            let sample = osc.waveform.sample(osc.phase) * osc.level;
            osc.phase += phase_increment;
            if osc.phase >= 1.0 {
                osc.phase -= 1.0;
            }
            sum += sample;
        }

        // Aplicar envolvente
        let env = self.envelope.next();
        let filtered = self.filter.process(sum * env);

        if self.envelope.is_finished() {
            self.active = false;
        }

        filtered
    }

    pub fn is_active(&self) -> bool {
        self.active && !self.envelope.is_finished()
    }
}

/// Nota MIDI activa con su voz de instrumento.
pub struct ActiveNote {
    pub voice: InstrumentVoice,
    pub note: u8,
    pub velocity: f32,
    pub start_time: f32,
}

impl ActiveNote {
    pub fn new(sample_rate: f32, patch: OscPatch, note: u8, velocity: f32) -> Self {
        // Convertir nota MIDI a frecuencia (A4 = 440 Hz, nota 69)
        let freq = 440.0 * 2.0_f32.powf((note as f32 - 69.0) / 12.0);
        let mut voice = InstrumentVoice::new(sample_rate, patch);
        voice.note_on(freq);

        Self {
            voice,
            note,
            velocity,
            start_time: 0.0,
        }
    }

    pub fn next(&mut self) -> f32 {
        self.voice.next()
    }

    pub fn release(&mut self) {
        self.voice.note_off();
    }

    pub fn is_active(&self) -> bool {
        self.voice.is_active()
    }
}

/// Polifonía simple: gestiona múltiples notas activas.
pub struct PolySynth {
    sample_rate: f32,
    notes: Vec<ActiveNote>,
    max_voices: usize,
    current_patch: OscPatch,
}

impl PolySynth {
    pub fn new(sample_rate: f32, max_voices: usize) -> Self {
        Self {
            sample_rate,
            notes: Vec::with_capacity(max_voices),
            max_voices,
            current_patch: OscPatch::default(),
        }
    }

    pub fn set_patch(&mut self, patch: OscPatch) {
        self.current_patch = patch;
    }

    pub fn note_on(&mut self, note: u8, velocity: f32) {
        // Si la nota ya está activa, reiniciarla
        if let Some(existing) = self.notes.iter_mut().find(|n| n.note == note) {
            existing.voice.note_on(440.0 * 2.0_f32.powf((note as f32 - 69.0) / 12.0));
            existing.velocity = velocity;
            return;
        }

        if self.notes.len() >= self.max_voices {
            // Robar la nota más antigua que ya esté en release
            if let Some(idx) = self.notes.iter().position(|n| !n.voice.is_active()) {
                self.notes[idx] = ActiveNote::new(self.sample_rate, self.current_patch.clone(), note, velocity);
            } else {
                // Eliminar la más antigua
                self.notes.remove(0);
                self.notes.push(ActiveNote::new(self.sample_rate, self.current_patch.clone(), note, velocity));
            }
        } else {
            self.notes.push(ActiveNote::new(self.sample_rate, self.current_patch.clone(), note, velocity));
        }
    }

    pub fn note_off(&mut self, note: u8) {
        if let Some(n) = self.notes.iter_mut().find(|n| n.note == note) {
            n.release();
        }
    }

    pub fn all_notes_off(&mut self) {
        for n in &mut self.notes {
            n.release();
        }
    }

    /// Renderiza un frame estéreo. Devuelve (left, right).
    pub fn render_frame(&mut self) -> (f32, f32) {
        let mut left = 0.0;
        let mut right = 0.0;

        // Renderizar notas activas
        self.notes.retain(|n| n.is_active());
        for n in &mut self.notes {
            let sample = n.next();
            left += sample * n.velocity;
            right += sample * n.velocity;
        }

        // Limpiar notas terminadas
        self.notes.retain(|n| n.is_active());

        (left, right)
    }

    pub fn num_active(&self) -> usize {
        self.notes.iter().filter(|n| n.is_active()).count()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_oscillator_sine() {
        let mut osc = Oscillator::new(44100.0);
        osc.set_frequency(440.0);
        osc.set_level(1.0);
        let s1 = osc.next();
        let s2 = osc.next();
        assert_ne!(s1, s2);
        assert!(s1.abs() <= 1.0);
    }

    #[test]
    fn test_envelope_adsr() {
        let mut env = Envelope::new(44100.0);
        env.attack_sec = 0.01;
        env.decay_sec = 0.01;
        env.sustain_level = 0.5;
        env.release_sec = 0.01;
        env.note_on();
        let mut max_val = 0.0f32;
        for _ in 0..44100 {
            let v = env.next();
            if v > max_val { max_val = v; }
            if env.is_finished() { break; }
        }
        assert!(max_val > 0.9);
    }

    #[test]
    fn test_synth_note() {
        let mut synth = PolySynth::new(44100.0, 16);
        synth.note_on(60, 0.8); // C4
        let (l, r) = synth.render_frame();
        assert!(l > 0.0 || r > 0.0);
        synth.note_off(60);
    }
}
