/**
 * DooDooDaw - Project data model.
 *
 * This file is the single source of truth for project shape. If you need a new
 * field, add it here first, then bump SCHEMA_VERSION.
 *
 * See docs/ARCHITECTURE.md for the rules that govern this model.
 */

export type TrackId = string
export type ClipId = string
export type SceneId = string

/** Bump when the project shape changes in a way that needs migration. */
export const SCHEMA_VERSION = 4

/** Default master bus level, linear gain (1 = unity). */
export const DEFAULT_MASTER_VOLUME = 0.85

/**
 * Clip-cell size (appearance setting).
 *
 * This is window state, not project data (see AD-012: which panels are open
 * is window state too), so it is deliberately NOT a `Project` field and does
 * not bump `SCHEMA_VERSION`. The app persists it in `localStorage` instead
 * (see `loadCellSize`/`saveCellSize` in `core/project/serialization.ts`).
 * The CSS variables it drives live in `src/styles/global.css`
 * (`--slot-h`, `--cell-w`, `--row-h` under `:root[data-cell-size='…']`).
 */
export const CELL_SIZES = ['compact', 'normal', 'large'] as const
export type CellSize = (typeof CELL_SIZES)[number]

export const CELL_SIZE_LABELS: Record<CellSize, string> = {
  compact: 'Compacta',
  normal: 'Normal',
  large: 'Grande',
}

export const DEFAULT_CELL_SIZE: CellSize = 'normal'

export function isCellSize(value: unknown): value is CellSize {
  return typeof value === 'string' && (CELL_SIZES as readonly string[]).includes(value)
}

export type TrackType = 'audio' | 'midi' | 'instrument' | 'group' | 'master'

/**
 * Mixer state for a single track.
 *
 * All values are in their natural units: volume is a linear gain multiplier
 * (1 = unity), pan is bipolar (-1 hard left, +1 hard right).
 */
export interface TrackMixer {
  volume: number
  pan: number
  muted: boolean
  solo: boolean
  armed: boolean
}

/** One cell of a track's step sequencer. */
export interface SequencerStep {
  /** Whether the step triggers anything. */
  on: boolean
  /** Semitone offset from the scale root. Ignored for percussion. */
  note: number
  /** 0..1 */
  velocity: number
}

/**
 * Per-track step sequencer.
 *
 * Steps are equal length in beats, so the grid follows the project tempo.
 * Melodic tracks pick a degree of the active scale rather than a raw
 * semitone, which is what makes it hard to play a note that clashes.
 */
/** How a held set of notes is unfolded over time. */
export type ArpMode = 'off' | 'up' | 'down' | 'updown' | 'random'

export const ARP_MODES: ArpMode[] = ['off', 'up', 'down', 'updown', 'random']

export const ARP_LABELS: Record<ArpMode, string> = {
  off: 'Apagado',
  up: 'Ascendente',
  down: 'Descendente',
  updown: 'Ida y vuelta',
  random: 'Aleatorio',
}

/** Waveforms of the built-in oscillator instrument. */
export const OSC_WAVES = ['sine', 'triangle', 'sawtooth', 'square'] as const
export type OscWave = (typeof OSC_WAVES)[number]

/** One of the four oscillators. Mixing and filtering happen after them. */
export interface OscillatorPart {
  on: boolean
  wave: OscWave
  /** -2..+2, relative to the note being played. */
  octave: number
  /** Cents, -100..100. */
  detune: number
  /** 0..1, before the shared filter. */
  level: number
}

/**
 * DDD's own oscillator instrument.
 *
 * Up to four oscillators, one amplitude envelope, one lowpass, and a single
 * FM path from oscillator 2 into oscillator 1. See AD-011.
 */
export interface OscPatch {
  oscillators: [OscillatorPart, OscillatorPart, OscillatorPart, OscillatorPart]
  /** 0..1. Oscillator 2 modulates the pitch of oscillator 1. */
  fm: number
  /** Lowpass cutoff in Hz. */
  cutoff: number
  /** Lowpass resonance (biquad Q). */
  resonance: number
  /** 0..1. Opens the filter at the attack and lets it close over the decay. */
  filterEnv: number
  attack: number
  decay: number
  /** 0..1 */
  sustain: number
  release: number
}

/** 'library' plays a built-in voice. 'osc' plays `osc`. */
export type SequencerSource = 'library' | 'osc'

export function defaultOscillatorPart(index: number): OscillatorPart {
  return {
    on: index === 0,
    wave: 'sawtooth',
    octave: 0,
    detune: 0,
    level: index === 0 ? 0.85 : 0.4,
  }
}

/** A plain saw, so the first note is obviously an oscillator. */
export function defaultOscPatch(): OscPatch {
  return {
    oscillators: [
      defaultOscillatorPart(0),
      defaultOscillatorPart(1),
      defaultOscillatorPart(2),
      defaultOscillatorPart(3),
    ],
    fm: 0,
    cutoff: 1400,
    resonance: 1,
    filterEnv: 0.25,
    attack: 0.008,
    decay: 0.22,
    sustain: 0.55,
    release: 0.18,
  }
}

export interface TrackSequencer {
  enabled: boolean
  /** Built-in voice. Used when `source` is 'library'. */
  voice: SynthVoice
  /** Which instrument this lane plays. */
  source: SequencerSource
  /** Patch for the oscillator instrument. Kept even while a library voice plays. */
  osc: OscPatch
  steps: SequencerStep[]
  /** 'drum' ignores notes, 'note' uses them. */
  mode: 'drum' | 'note'
  /**
   * Arpeggiator. When the mode is not 'off' the ON steps form a chord, and the
   * engine unfolds it once per `rate` grid steps instead of reading the steps
   * one at a time.
   */
  arp: { mode: ArpMode; rate: number }
}

export interface Track {
  id: TrackId
  name: string
  type: TrackType
  color: string
  mixer: TrackMixer
  /** Insert effects, in signal order. The first added is applied first. */
  devices: EffectInstance[]
  /** Null until the track is given a sequencer. */
  sequencer: TrackSequencer | null
}

/**
 * Built-in voices for the prototype engine.
 *
 * All of these are synthesised in the browser, so the project ships no
 * third-party audio and stays free of sample-library licensing entirely.
 */
export type SynthVoice =
  // percussion
  | 'kick'
  | 'snare'
  | 'clap'
  | 'hat'
  | 'openHat'
  | 'rim'
  | 'tomLow'
  | 'tomMid'
  | 'tomHigh'
  | 'crash'
  | 'ride'
  | 'shaker'
  | 'cowbell'
  | 'congaLow'
  | 'congaHigh'
  | 'bongo'
  | 'clave'
  | 'timbale'
  | 'tambora'
  | 'guiro'
  | 'brushSnare'
  // bass
  | 'sub'
  | 'bass'
  | 'reese'
  | 'acid'
  // keys
  | 'piano'
  | 'rhodes'
  | 'marimba'
  | 'vibraphone'
  | 'organ'
  // pad / lead
  | 'pad'
  | 'strings'
  | 'lead'
  | 'pluck'
  | 'brass'
  | 'flute'
  | 'choir'
  | 'bells'
  | 'acidLead'
  | 'stab'

export type VoiceCategory = 'percussion' | 'bass' | 'keys' | 'lead'

export const VOICE_CATEGORY: Record<SynthVoice, VoiceCategory> = {
  kick: 'percussion',
  snare: 'percussion',
  clap: 'percussion',
  hat: 'percussion',
  openHat: 'percussion',
  rim: 'percussion',
  tomLow: 'percussion',
  tomMid: 'percussion',
  tomHigh: 'percussion',
  crash: 'percussion',
  ride: 'percussion',
  shaker: 'percussion',
  cowbell: 'percussion',
  congaLow: 'percussion',
  congaHigh: 'percussion',
  bongo: 'percussion',
  clave: 'percussion',
  timbale: 'percussion',
  tambora: 'percussion',
  guiro: 'percussion',
  brushSnare: 'percussion',
  sub: 'bass',
  bass: 'bass',
  reese: 'bass',
  acid: 'bass',
  piano: 'keys',
  rhodes: 'keys',
  marimba: 'keys',
  vibraphone: 'keys',
  organ: 'keys',
  pad: 'lead',
  strings: 'lead',
  lead: 'lead',
  pluck: 'lead',
  brass: 'lead',
  flute: 'lead',
  choir: 'lead',
  bells: 'lead',
  acidLead: 'lead',
  stab: 'lead',
}

export const VOICE_LABELS: Record<SynthVoice, string> = {
  kick: 'Bombo',
  snare: 'Caja',
  clap: 'Palmas',
  hat: 'Charles cerrado',
  openHat: 'Charles abierto',
  rim: 'Aro',
  tomLow: 'Tom grave',
  tomMid: 'Tom medio',
  tomHigh: 'Tom agudo',
  crash: 'Crash',
  ride: 'Ride',
  shaker: 'Shaker',
  cowbell: 'Campana',
  congaLow: 'Conga grave',
  congaHigh: 'Conga agudo',
  bongo: 'Bongó',
  clave: 'Clave',
  timbale: 'Timbal',
  tambora: 'Tambora',
  guiro: 'Güiro',
  brushSnare: 'Caja escobillas',
  sub: 'Sub',
  bass: 'Bajo',
  reese: 'Reese',
  acid: 'Bajo ácido',
  piano: 'Piano',
  rhodes: 'Rhodes',
  marimba: 'Marimba',
  vibraphone: 'Vibráfono',
  organ: 'Órgano',
  pad: 'Pad',
  strings: 'Cuerdas',
  lead: 'Lead',
  pluck: 'Pluck',
  brass: 'Metal',
  flute: 'Flauta',
  choir: 'Coro',
  bells: 'Campanas',
  acidLead: 'Lead ácido',
  stab: 'Stab Detroit',
}

export type ClipContent =
  | { kind: 'synth'; voice: SynthVoice }
  /** The track's oscillator patch, played at the clip's pitch. */
  | { kind: 'osc'; patch: OscPatch }
  /** Audio file playback arrives in Phase 2 with the native engine. */
  | { kind: 'audio'; assetId: string }

export interface Clip {
  id: ClipId
  name: string
  color: string
  /** Length in beats. The project tempo converts this to seconds. */
  lengthBeats: number
  content: ClipContent
}

export interface Scene {
  id: SceneId
  name: string
}

/**
 * A project as stored on disk.
 *
 * Timing is expressed in beats, never seconds. The project owns the tempo;
 * the host owns the sample rate.
 */
export interface Project {
  schemaVersion: number
  name: string
  bpm: number
  timeSignature: [number, number]
  tracks: Track[]
  scenes: Scene[]
  /** slots[trackId][slotIndex] is a Clip or null. Array length == scenes.length */
  slots: Record<TrackId, (Clip | null)[]>
  /** Imported audio files. Buffers are runtime-only. */
  assets: Record<AssetId, AudioAsset>
  /** Clips placed on the Arrangement timeline. */
  arrangement: ArrangementClip[]
  /** Performance pad bank. */
  pads: PadGrid
  /** Pitch and quantise settings. */
  scale: ScaleSettings
  /** Master bus level, linear gain (1 = unity). */
  masterVolume: number
}

/** ---- Palette ---------------------------------------------------------- */

export const TRACK_COLORS = [
  '#e8836a',
  '#e8b96a',
  '#a8c86a',
  '#68c8a8',
  '#6aa8e8',
  '#a86ae8',
  '#e86ac0',
  '#8a8f99',
] as const

export function colorAt(index: number): string {
  const entry = TRACK_COLORS[index % TRACK_COLORS.length]
  return entry ?? TRACK_COLORS[0]
}

/** ---- Helpers ---------------------------------------------------------- */

export function createId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  // Fallback for older runtimes.
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0
    const v = c === 'x' ? r : (r & 0x3) | 0x8
    return v.toString(16)
  })
}

export function createTrack(name: string, index: number, type: TrackType = 'instrument'): Track {
  return {
    id: createId(),
    name,
    type,
    color: colorAt(index),
    mixer: { volume: 0.8, pan: 0, muted: false, solo: false, armed: false },
    devices: [],
    sequencer: null,
  }
}

/** Default step count: four beats of sixteenths. */
export const DEFAULT_STEPS = 16

export function createSequencer(
  voice: SynthVoice = 'kick',
  mode: 'drum' | 'note' = 'drum',
  steps = DEFAULT_STEPS,
): TrackSequencer {
  return {
    enabled: false,
    voice,
    source: 'library',
    osc: defaultOscPatch(),
    mode,
    arp: { mode: 'off', rate: 1 },
    steps: Array.from({ length: steps }, () => ({ on: false, note: 0, velocity: 0.9 })),
  }
}

export function createScene(name: string): Scene {
  return { id: createId(), name }
}

export function createClip(name: string, color: string, voice: SynthVoice, lengthBeats = 4): Clip {
  return { id: createId(), name, color, lengthBeats, content: { kind: 'synth', voice } }
}

/** Return the clip in a track's slot, or undefined if empty/out of range. */
export function getSlot(project: Project, trackId: TrackId, slotIndex: number): Clip | null {
  return project.slots[trackId]?.[slotIndex] ?? null
}

/** True when no track in the project has solo enabled. */
export function hasSolo(project: Project): boolean {
  return project.tracks.some((t) => t.mixer.solo)
}

/** Whether a track should be audible given mute/solo state. */
export function isTrackAudible(project: Project, track: Track): boolean {
  if (track.mixer.muted) return false
  return hasSolo(project) ? track.mixer.solo : true
}

// ==========================================================================
// Phase 1.5 — assets, arrangement, pads, scale
//
// These concepts are added to the model now so the UI has something stable to
// grow into. Not every one is wired to the engine yet; see ROADMAP.md.
// ==========================================================================

export type AssetId = string

/**
 * An imported audio file.
 *
 * `buffer` is deliberately NOT serialised: audio megabytes in a JSON project
 * file is not acceptable. On reload the asset is re-resolved from the user's
 * original file. The project keeps the metadata needed to render waveforms and
 * to detect that the file is missing.
 */
export interface AudioAsset {
  id: AssetId
  name: string
  durationSeconds: number
  /** Normalised 0..1 peak envelope, for drawing the waveform. */
  peaks: number[]
  /** Present only at runtime. */
  buffer?: AudioBuffer
}

/** A clip placed on the Arrangement timeline. References a Clip by id. */
export interface ArrangementClip {
  id: string
  trackId: TrackId
  clipId: ClipId
  /** Position and length in beats. */
  startBeat: number
  lengthBeats: number
}

/** What a pad triggers. */
export interface PadMapping {
  id: string
  name: string
  color: string
  /** Clip this pad launches, or null when the pad is empty. */
  clipId: ClipId | null
  /** Track the clip belongs to; needed because clips live inside tracks. */
  trackId: TrackId | null
}

/**
 * The performance pad bank.
 *
 * Sizing is fixed per preset rather than free-form: a live grid you have to
 * configure is a grid you never use.
 */
export interface PadGrid {
  rows: number
  cols: number
  pads: PadMapping[]
}

export type PadPreset = '4x4' | '8x4' | '8x8' | '16x4'

export const PAD_PRESETS: Record<PadPreset, { rows: number; cols: number }> = {
  '4x4': { rows: 4, cols: 4 },
  '8x4': { rows: 8, cols: 4 },
  '8x8': { rows: 8, cols: 8 },
  '16x4': { rows: 16, cols: 4 },
}

export type ScaleName =
  | 'chromatic'
  | 'major'
  | 'minor'
  | 'dorian'
  | 'mixolydian'
  | 'phrygian'
  | 'pentatonicMinor'
  | 'pentatonicMajor'
  | 'blues'
  | 'harmonicMinor'

/** Semitone offsets from the root, ascending. */
export const SCALES: Record<ScaleName, number[]> = {
  chromatic: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11],
  major: [0, 2, 4, 5, 7, 9, 11],
  minor: [0, 2, 3, 5, 7, 8, 10],
  dorian: [0, 2, 3, 5, 7, 9, 10],
  mixolydian: [0, 2, 4, 5, 7, 9, 10],
  phrygian: [0, 1, 3, 5, 7, 8, 10],
  pentatonicMinor: [0, 3, 5, 7, 10],
  pentatonicMajor: [0, 2, 4, 7, 9],
  blues: [0, 3, 5, 6, 7, 10],
  harmonicMinor: [0, 2, 3, 5, 7, 8, 11],
}

export const SCALE_LABELS: Record<ScaleName, string> = {
  chromatic: 'Cromática',
  major: 'Mayor',
  minor: 'Menor',
  dorian: 'Dórico',
  mixolydian: 'Mixolidio',
  phrygian: 'Frigio',
  pentatonicMinor: 'Pentatónica menor',
  pentatonicMajor: 'Pentatónica mayor',
  blues: 'Blues',
  harmonicMinor: 'Menor armónica',
}

export const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'] as const

/**
 * Pitch and entry-grid settings.
 *
 * `gridBeats` is the quantise resolution for the sequencer, note entry and
 * Session clip launch. Keeping it in beats (not seconds) means changing
 * tempo does not break what the musician laid down.
 */
export interface ScaleSettings {
  root: number
  scale: ScaleName
  octave: number
  gridBeats: number
}

export const GRID_OPTIONS = [
  { beats: 0.25, label: '1/16' },
  { beats: 0.5, label: '1/8' },
  { beats: 1, label: '1/4' },
  { beats: 2, label: '1/2' },
  { beats: 4, label: '1 compás' },
] as const

/** Build an empty pad grid for a preset, wired to nothing yet. */
export function createPadGrid(preset: PadPreset): PadGrid {
  const { rows, cols } = PAD_PRESETS[preset]
  const pads: PadMapping[] = Array.from({ length: rows * cols }, () => ({
    id: createId(),
    name: '',
    color: '#2b2b2b',
    clipId: null,
    trackId: null,
  }))
  return { rows, cols, pads }
}

export function defaultScale(): ScaleSettings {
  return { root: 0, scale: 'minor', octave: 4, gridBeats: 0.5 }
}

/** Snap a beat position to the grid resolution. */
export function quantise(beat: number, gridBeats: number): number {
  if (gridBeats <= 0) return beat
  return Math.round(beat / gridBeats) * gridBeats
}

/** Is this semitone inside the active scale? Used to dim notes that are out. */
export function isInScale(semitone: number, scale: ScaleSettings): boolean {
  const relative = (((semitone - scale.root) % 12) + 12) % 12
  return SCALES[scale.scale].includes(relative)
}

// ==========================================================================
// Insert effects
// ==========================================================================

export type EffectId =
  | 'eq3'
  | 'filter'
  | 'compressor'
  | 'distortion'
  | 'bitcrush'
  | 'chorus'
  | 'phaser'
  | 'tremolo'
  | 'delay'
  | 'reverb'
  | 'voice'
  | 'vocoder'

export type EffectCategory =
  | 'eq'
  | 'dynamics'
  | 'filter'
  | 'time'
  | 'modulation'
  | 'distortion'
  | 'creative'

export interface EffectParamDef {
  id: string
  name: string
  min: number
  max: number
  default: number
  unit?: string
  curve?: 'linear' | 'exp'
}

export interface EffectDef {
  id: EffectId
  name: string
  category: EffectCategory
  params: EffectParamDef[]
}

/** An effect placed on a track's insert chain. */
export interface EffectInstance {
  id: string
  type: EffectId
  enabled: boolean
  params: Record<string, number>
}

export interface ClipLocation {
  trackId: TrackId
  clip: Clip
  /** -1 when the clip only exists on the Arrangement, not in a Session slot. */
  slotIndex: number
}

/** Locate any clip in the project, whether it sits in a slot or on the timeline. */
export function findClip(project: Project, clipId: ClipId): ClipLocation | null {
  for (const track of project.tracks) {
    const row = project.slots[track.id] ?? []
    const index = row.findIndex((c) => c?.id === clipId)
    const slotClip = index >= 0 ? row[index] : null
    if (slotClip) return { trackId: track.id, clip: slotClip, slotIndex: index }
  }
  for (const entry of project.arrangement) {
    if (entry.clipId !== clipId) continue
    for (const track of project.tracks) {
      if (track.id !== entry.trackId) continue
      const row = project.slots[track.id] ?? []
      const slotClip = row.find((c) => c?.id === clipId)
      if (slotClip) return { trackId: track.id, clip: slotClip, slotIndex: -1 }
    }
  }
  return null
}