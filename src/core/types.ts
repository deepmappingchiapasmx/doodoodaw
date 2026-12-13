/**
 * DooDooDaw - Project data model (professional).
 *
 * This file is the single source of truth for project shape. If you need a new
 * field, add it here first, then bump SCHEMA_VERSION.
 *
 * Model covers: Session View, Arrangement View, mixer (sends/returns/groups/
 * master), automation, MIDI mapping, warp markers, rendering, and plugin
 * hosting placeholders. Nothing here depends on Web Audio or any host API.
 */

export type TrackId = string
export type ClipId = string
export type SceneId = string
export type DeviceId = string
export type LaneId = string
export type GroupId = string
export type ReturnId = string
export type AutomationLaneId = string
export type PluginId = string

/** Bump when the project shape changes in a way that needs migration. */
export const SCHEMA_VERSION = 6

/** Default master bus level, linear gain (1 = unity). */
export const DEFAULT_MASTER_VOLUME = 0.85

/** Default ceiling for the master limiter (dBFS). */
export const DEFAULT_MASTER_CEILING_DB = -1.0

export type TrackType =
  | 'audio'
  | 'midi'
  | 'instrument'
  | 'group'
  | 'return'
  | 'master'

/**
 * Mixer state for a single track.
 *
 * All values are in their natural units: volume is a linear gain multiplier
 * (1 = unity), pan is bipolar (-1 hard left, +1 hard right).
 */
export interface TrackMixer {
  volume: number          // 0..2 (0 = silence, 1 = unity, >1 headroom)
  pan: number             // -1..1
  muted: boolean
  solo: boolean
  armed: boolean
  /** Pre-fader send level to each return track, keyed by return track id. */
  sends?: Record<ReturnId, number>   // 0..1 each
  /** Mono/stereo collapse for the track. */
  mono?: boolean
  /** Phase invert. */
  phaseInvert?: boolean
  /** Input monitoring (for armed audio/midi tracks). */
  inputMonitor?: 'off' | 'auto' | 'on'
}

/** One cell of a track's step sequencer. */
export interface SequencerStep {
  /** Whether the step triggers anything. */
  on: boolean
  /** Semitone offset from the scale root. Ignored for percussion. */
  note: number
  /** 0..1 velocity. */
  velocity: number
}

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
  icon?: string
  mixer: TrackMixer
  /** Insert effects, in signal order. The first added is applied first. */
  devices: EffectInstance[]
  /** Null until the track is given a sequencer. */
  sequencer: TrackSequencer | null
  /** Group this track belongs to (folder/group tracks). */
  groupId?: GroupId | null
  /** Output routing: which track/group receives this track's audio. Null = master. */
  outputTo?: TrackId | null
  /** Clip color overrides per slot (optional visual layering). */
  clipColors?: Record<number, string>
}

/**
 * Built-in voices for the prototype engine.
 *
 * All of these are synthesised at runtime, so the project ships no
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
  /** Audio file playback. */
  | { kind: 'audio'; assetId: string }
  /** MIDI clip: note events on a piano-roll grid. */
  | { kind: 'midi'; notes: MidiNote[]; chordMode: boolean }

/** A single MIDI note event inside a clip. */
export interface MidiNote {
  id: string
  /** Pitch in MIDI note numbers (0-127). */
  pitch: number
  /** Start position in beats, relative to clip start. */
  startBeat: number
  /** Duration in beats. */
  lengthBeats: number
  /** Velocity 0..1. */
  velocity: number
  /** Muted notes still occupy grid but don't sound. */
  muted: boolean
}

export interface Clip {
  id: ClipId
  name: string
  color: string
  /** Length in beats. The project tempo converts this to seconds. */
  lengthBeats: number
  content: ClipContent
  /** Fade in duration in seconds (0 = none). */
  fadeInSec?: number
  /** Fade out duration in seconds (0 = none). */
  fadeOutSec?: number
  /** Gain applied to this clip (linear). */
  gain?: number
  /** Warp markers: map clip beats to audio seconds for time-stretching. */
  warpMarkers?: WarpMarker[]
  /** Loop points within the clip (beats). */
  loopStart?: number
  loopEnd?: number
  /** Reverse playback. */
  reverse?: boolean
}

/** A warp marker: clip beat -> source audio seconds. */
export interface WarpMarker {
  clipBeat: number
  sourceSeconds: number
}

export interface Scene {
  id: SceneId
  name: string
  color?: string
  /** Tempo override for this scene (null = use project tempo). */
  tempoOverride?: number
  /** Time signature override for this scene (null = use project signature). */
  timeSignatureOverride?: [number, number] | null
}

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
  /** Master bus insert effects (applied after all track outputs). */
  masterDevices: EffectInstance[]
  /** Send/return bus tracks (type 'return'). Audio routed here from sends. */
  returnTracks: ReturnId[]
  /** Send amount per source track -> return track. */
  sends: SendRouting[]
  /** Groups of tracks (folders / busses). */
  groups: TrackGroup[]
  /** Tempo automation over the arrangement (beat -> bpm). */
  tempoAutomation: AutomationPoint[]
  /** Time signature changes over the arrangement (beat -> [num, den]). */
  timeSignatureChanges: TimeSignatureChange[]
  /** Arrangement markers (named points on the timeline). */
  markers: ArrangementMarker[]
  /** Historial de deshacer/rehacer (estado de proyecto en snapshots). */
  undoHistory: ProjectSnapshot[]
  /** Automatización de parámetros por pista y dispositivo. */
  automation: AutomationLane[]
  /** MIDI control surface mappings (controller cc -> target param). */
  midiMappings: MidiMapping[]
  /** Plugin instances hosted in the project (VST3/CLAP placeholders). */
  plugins: PluginInstance[]
  /** Render settings (export). */
  renderSettings: RenderSettings
}

/** A send routing from a source track to a return track. */
export interface SendRouting {
  id: string
  sourceTrackId: TrackId
  returnTrackId: ReturnId
  /** 0..1 send amount (pre-fader). */
  amount: number
}

/** A group (folder/bus) of tracks sharing a bus. */
export interface TrackGroup {
  id: GroupId
  name: string
  color: string
  /** Track ids belonging to this group. */
  trackIds: TrackId[]
  /** Bus mixer state for the group. */
  mixer: TrackMixer
  devices: EffectInstance[]
  /** Whether the group folder is collapsed in the UI. */
  collapsed: boolean
}

/** A time signature change at a specific arrangement beat. */
export interface TimeSignatureChange {
  beat: number
  timeSignature: [number, number]
}

/** A named marker on the arrangement timeline. */
export interface ArrangementMarker {
  id: string
  name: string
  beat: number
  color: string
}

/** A MIDI control surface mapping. */
export interface MidiMapping {
  id: string
  /** Controller CC number (0-127) or note number. */
  cc: number
  /** Type of controller message. */
  type: 'cc' | 'note' | 'pitchbend' | 'aftertouch'
  /** Target: trackId.deviceId.paramId or 'master.volume' etc. */
  target: string
  /** Scale the raw 0-127 value to this range. */
  min: number
  max: number
  /** Whether the mapping is learned (active). */
  enabled: boolean
  /** Channel filter (1-16, 0 = all). */
  channel: number
}

/** A hosted plugin instance placeholder (VST3 / CLAP / LV2). */
export interface PluginInstance {
  id: PluginId
  /** Plugin format. */
  format: 'vst3' | 'clap' | 'lv2'
  /** Path or identifier of the plugin on the system. */
  path: string
  name: string
  /** Which track this plugin is inserted on (null = master). */
  trackId: TrackId | null
  /** Serialised plugin state (preset). */
  state: Record<string, unknown>
  /** Whether the plugin window is open. */
  editorOpen: boolean
  /** Whether the plugin is known to have crashed. */
  crashed: boolean
}

/** Render / export settings. */
export interface RenderSettings {
  /** 'realtime' | 'offline' (faster than realtime when possible). */
  mode: 'realtime' | 'offline'
  /** Output format. */
  format: 'wav' | 'mp3' | 'flac' | 'ogg'
  /** Sample rate for export. */
  sampleRate: number
  /** Bit depth. */
  bitDepth: 16 | 24 | 32
  /** Whether to dither when reducing bit depth. */
  dither: boolean
  /** Normalise to this dBFS peak (null = none). */
  normaliseDb: number | null
  /** Export stems per track (true) or single mix (false). */
  stems: boolean
  /** Include master effects in export. */
  includeMaster: boolean
  /** Start beat for render range. */
  startBeat: number
  /** End beat for render range (null = end of arrangement). */
  endBeat: number | null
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
  '#c86a6a',
  '#6ac8a8',
  '#6aa8c8',
  '#a86ac8',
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
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0
    const v = c === 'x' ? r : (r & 0x3) | 0x8
    return v.toString(16)
  })
}

export function createTrack(
  name: string,
  index: number,
  type: TrackType = 'instrument',
): Track {
  return {
    id: createId(),
    name,
    type,
    color: colorAt(index),
    mixer: { volume: 0.8, pan: 0, muted: false, solo: false, armed: false, sends: {}, mono: false, phaseInvert: false, inputMonitor: 'off' },
    devices: [],
    sequencer: null,
    groupId: null,
    outputTo: null,
    clipColors: {},
  }
}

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

export function createClip(
  name: string,
  color: string,
  voice: SynthVoice,
  lengthBeats = 4,
): Clip {
  return { id: createId(), name, color, lengthBeats, content: { kind: 'synth', voice }, fadeInSec: 0, fadeOutSec: 0, gain: 1, warpMarkers: [], reverse: false }
}

export function createMidiClip(
  name: string,
  color: string,
  lengthBeats = 4,
): Clip {
  return { id: createId(), name, color, lengthBeats, content: { kind: 'midi', notes: [], chordMode: false }, fadeInSec: 0, fadeOutSec: 0, gain: 1, warpMarkers: [], reverse: false }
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
  /** Sample rate of the source file. */
  sampleRate: number
  /** Channels (1 = mono, 2 = stereo). */
  channels: number
  /** Present only at runtime. */
  buffer?: AudioBuffer
  /** Original file path (for FileSystemAccessHandle re-resolution). */
  filePath?: string
  /** File modification timestamp for cache invalidation. */
  fileLastModified?: number
}

/** A clip placed on the Arrangement timeline. References a Clip by id. */
export interface ArrangementClip {
  id: string
  trackId: TrackId
  clipId: ClipId
  /** Position and length in beats. */
  startBeat: number
  lengthBeats: number
  /** Gain override for this placement. */
  gain?: number
  /** Muted placement. */
  muted?: boolean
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
  /** Velocity override when triggered by pad. */
  velocity: number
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

export interface ScaleSettings {
  root: number
  scale: ScaleName
  octave: number
  gridBeats: number
}

export const GRID_OPTIONS = [
  { beats: 0.0625, label: '1/32' },
  { beats: 0.125, label: '1/32t' },
  { beats: 0.25, label: '1/16' },
  { beats: 0.333, label: '1/16t' },
  { beats: 0.5, label: '1/8' },
  { beats: 0.667, label: '1/8t' },
  { beats: 1, label: '1/4' },
  { beats: 1.333, label: '1/4t' },
  { beats: 2, label: '1/2' },
  { beats: 4, label: '1 compás' },
  { beats: 8, label: '2 compases' },
] as const

export function createPadGrid(preset: PadPreset): PadGrid {
  const { rows, cols } = PAD_PRESETS[preset]
  const pads: PadMapping[] = Array.from({ length: rows * cols }, () => ({
    id: createId(),
    name: '',
    color: '#2b2b2b',
    clipId: null,
    trackId: null,
    velocity: 1,
  }))
  return { rows, cols, pads }
}

export function defaultScale(): ScaleSettings {
  return { root: 0, scale: 'minor', octave: 4, gridBeats: 0.5 }
}

export function quantise(beat: number, gridBeats: number): number {
  if (gridBeats <= 0) return beat
  return Math.round(beat / gridBeats) * gridBeats
}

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
  | 'utility'

export interface EffectParamDef {
  id: string
  name: string
  min: number
  max: number
  default: number
  unit?: string
  curve?: 'linear' | 'exp' | 'db'
  /** Whether automating this parameter produces clicks (needs smoothing). */
  smooth?: boolean
}

export interface EffectDef {
  id: EffectId
  name: string
  category: EffectCategory
  params: EffectParamDef[]
}

/** An effect placed on a track's insert chain. */
export interface EffectInstance {
  id: DeviceId
  type: EffectId
  enabled: boolean
  params: Record<string, number>
  /** Whether this device is folded/collapsed in the UI. */
  folded: boolean
}

export interface ClipLocation {
  trackId: TrackId
  clip: Clip
  /** -1 when the clip only exists on the Arrangement, not in a Session slot. */
  slotIndex: number
}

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

// ==========================================================================
// Undo / Automation / Project snapshot
// ==========================================================================

export type AutomationMode = 'off' | 'read' | 'write' | 'touch' | 'latch'

/** Un snapshot del proyecto para deshacer/rehacer. */
export interface ProjectSnapshot {
  id: string
  name: string
  timestamp: number
  project: Project
}

/** Un carril de automatización: un parámetro de un dispositivo a lo largo del tiempo. */
export interface AutomationLane {
  id: AutomationLaneId
  trackId: TrackId
  deviceId: string
  paramId: string
  /** Puntos (beat, valor) ordenados por beat. */
  points: AutomationPoint[]
  /** Curve type between points. */
  curve: 'linear' | 'step' | 'smooth'
}

/** Un punto de automatización en un momento musical determinado. */
export interface AutomationPoint {
  beat: number
  value: number
}
