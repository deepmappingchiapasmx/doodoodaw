/**
 * Oscillator instrument data.
 *
 * No Web Audio here. The engine builds the nodes; this file only describes
 * the patch and keeps saved values inside the ranges the graph can play.
 * See docs/DECISIONS.md AD-011.
 */

import {
  OSC_WAVES,
  defaultOscPatch,
  type OscPatch,
  type OscWave,
  type OscillatorPart,
} from '../types.ts'

export interface OscPreset {
  id: string
  label: string
  patch: OscPatch
}

function part(over: Partial<OscillatorPart> & Pick<OscillatorPart, 'wave'>): OscillatorPart {
  return {
    on: true,
    octave: 0,
    detune: 0,
    level: 0.7,
    ...over,
  }
}

function off(): OscillatorPart {
  return { on: false, wave: 'sine', octave: 0, detune: 0, level: 0 }
}

function patch(over: Omit<Partial<OscPatch>, 'oscillators'> & { oscillators: OscPatch['oscillators'] }): OscPatch {
  return { ...defaultOscPatch(), ...over }
}

/**
 * Starting points for a live set. Tuned as original patches for this
 * instrument: a round bass, a square lead, a slow pad, a short stab and a
 * two-operator bell. They are not transcriptions of a commercial synth.
 */
export const OSC_PRESETS: readonly OscPreset[] = [
  {
    id: 'bajo',
    label: 'Bajo',
    patch: patch({
      oscillators: [
        part({ wave: 'sawtooth', octave: -1, level: 0.9 }),
        part({ wave: 'square', octave: -1, detune: 8, level: 0.28 }),
        off(),
        off(),
      ],
      fm: 0.04,
      cutoff: 240,
      resonance: 9,
      filterEnv: 0.72,
      attack: 0.004,
      decay: 0.16,
      sustain: 0.35,
      release: 0.08,
    }),
  },
  {
    id: 'lead',
    label: 'Lead',
    patch: patch({
      oscillators: [
        part({ wave: 'square', level: 0.75 }),
        part({ wave: 'sawtooth', detune: 10, level: 0.35 }),
        off(),
        off(),
      ],
      fm: 0.1,
      cutoff: 1800,
      resonance: 2.5,
      filterEnv: 0.4,
      attack: 0.01,
      decay: 0.18,
      sustain: 0.62,
      release: 0.14,
    }),
  },
  {
    id: 'pad',
    label: 'Pad',
    patch: patch({
      oscillators: [
        part({ wave: 'sawtooth', detune: -7, level: 0.55 }),
        part({ wave: 'sawtooth', detune: 7, level: 0.55 }),
        part({ wave: 'triangle', octave: 1, level: 0.16 }),
        off(),
      ],
      fm: 0,
      cutoff: 1600,
      resonance: 0.7,
      filterEnv: 0.15,
      attack: 0.45,
      decay: 0.5,
      sustain: 0.75,
      release: 0.9,
    }),
  },
  {
    id: 'stab',
    label: 'Stab',
    patch: patch({
      oscillators: [
        part({ wave: 'sawtooth', level: 0.8 }),
        part({ wave: 'square', detune: 12, level: 0.4 }),
        off(),
        off(),
      ],
      fm: 0.06,
      cutoff: 980,
      resonance: 7,
      filterEnv: 0.9,
      attack: 0.003,
      decay: 0.11,
      sustain: 0.08,
      release: 0.07,
    }),
  },
  {
    id: 'campana',
    label: 'Campana',
    patch: patch({
      oscillators: [
        part({ wave: 'sine', level: 0.75 }),
        // Heard only as the modulator: level 0, still running for FM.
        part({ wave: 'sine', octave: 1, level: 0 }),
        off(),
        off(),
      ],
      fm: 0.62,
      cutoff: 4200,
      resonance: 0.8,
      filterEnv: 0,
      attack: 0.002,
      decay: 0.85,
      sustain: 0.04,
      release: 0.45,
    }),
  },
]

/** Frequency of the scale root. Octave 4, root 0 is C4. Octave 4, root 9 is A4. */
export function scaleRootHz(octave: number, root: number): number {
  const midi = (octave + 1) * 12 + root
  return 440 * Math.pow(2, (midi - 69) / 12)
}

export function cloneOscPatch(patch: OscPatch): OscPatch {
  return sanitizeOscPatch(patch)
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function num(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

function sanitizePart(value: unknown, index: number): OscillatorPart {
  const fallback = defaultOscPatch().oscillators[index] ?? {
    on: false,
    wave: 'sine' as const,
    octave: 0,
    detune: 0,
    level: 0,
  }
  if (!isRecord(value)) return { ...fallback }
  const wave = value['wave']
  return {
    on: value['on'] === true,
    wave: typeof wave === 'string' && (OSC_WAVES as readonly string[]).includes(wave)
      ? (wave as OscWave)
      : fallback.wave,
    octave: clamp(Math.round(num(value['octave'], fallback.octave)), -2, 2),
    detune: clamp(num(value['detune'], fallback.detune), -100, 100),
    level: clamp(num(value['level'], fallback.level), 0, 1),
  }
}

/** A patch safe to build into an audio graph and to write into a project. */
export function sanitizeOscPatch(value: unknown): OscPatch {
  const raw = isRecord(value) ? value : {}
  const base = defaultOscPatch()
  const parts = Array.isArray(raw['oscillators']) ? raw['oscillators'] : base.oscillators
  return {
    oscillators: [
      sanitizePart(parts[0], 0),
      sanitizePart(parts[1], 1),
      sanitizePart(parts[2], 2),
      sanitizePart(parts[3], 3),
    ],
    fm: clamp(num(raw['fm'], base.fm), 0, 1),
    cutoff: clamp(num(raw['cutoff'], base.cutoff), 40, 12000),
    resonance: clamp(num(raw['resonance'], base.resonance), 0.1, 18),
    filterEnv: clamp(num(raw['filterEnv'], base.filterEnv), 0, 1),
    attack: clamp(num(raw['attack'], base.attack), 0.001, 2),
    decay: clamp(num(raw['decay'], base.decay), 0.01, 2),
    sustain: clamp(num(raw['sustain'], base.sustain), 0, 1),
    release: clamp(num(raw['release'], base.release), 0.01, 3),
  }
}
