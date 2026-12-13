/**
 * DooDooDaw - The UI/engine boundary.
 *
 * THIS IS THE MOST IMPORTANT FILE IN THE PROJECT.
 *
 * The UI depends on this interface and never on an implementation. Phase 1
 * uses WebAudioEngine; Phase 2 introduces NativeEngine (Rust via Tauri)
 * behind the same contract, with no change to the UI layer.
 *
 * See docs/DECISIONS.md AD-001.
 */

import type {
  AudioAsset,
  AutomationLane,
  Clip,
  EffectId,
  EffectInstance,
  Project,
  TrackId,
  TrackSequencer,
} from '../types'

/** Opaque handle returned by triggerClip, used to stop that specific voice. */
export type TriggerHandle = string

export type ClipPlaybackState = 'stopped' | 'triggered' | 'playing'

export interface TransportSnapshot {
  playing: boolean
  bpm: number
  /** Playhead position in beats since the start of the project. */
  positionBeats: number
  /** Current bar.beat.sixteenth string for the transport display. */
  positionBars?: string
}

export interface TransportState extends TransportSnapshot {
  /** Whether the metronome is enabled. */
  metronome: boolean
  /** Master volume (linear gain). */
  masterVolume: number
  /** Recording state. */
  recording: boolean
}

export interface TrackMeter {
  peak: number
  rms: number
}

export type TrackParam = 'volume' | 'pan' | 'send'

export interface EngineEvents {
  transportChange: (snapshot: TransportSnapshot) => void
  clipStateChange: (trackId: TrackId, slotIndex: number, state: ClipPlaybackState) => void
  meterUpdate: (trackId: TrackId, meter: TrackMeter) => void
  /** Master-bus level, for the transport meter. */
  masterMeter: (meter: TrackMeter) => void
  trackChange: (trackId: TrackId) => void
  recordingChange: (recording: boolean) => void
  micChange: (trackId: TrackId, open: boolean) => void
  /** Fires for every sequencer step that becomes current, on or off. */
  sequencerStep: (trackId: TrackId, stepIndex: number) => void
  /** Fires when an automation point value changes while playing. */
  automationUpdate: (laneId: string, beat: number, value: number) => void
}

export interface DddEngine {
  // ---- lifecycle -------------------------------------------------------
  init(): Promise<void>
  loadProject(project: Project): Promise<void>
  dispose(): Promise<void>

  // ---- transport -------------------------------------------------------
  play(sceneIndex?: number): Promise<void>
  stop(): void
  getTransportSnapshot(): TransportSnapshot
  /** Set project tempo and grid. Mirrored while playing so the clock stays anchored. */
  setTransportSettings(bpm: number, gridBeats: number): void
  /** Turn the metronome (bar-accented click) on or off. */
  setMetronome(enabled: boolean): void
  /** Set master bus gain (linear, 1 = unity). */
  setMasterVolume(value: number): void

  // ---- clips -----------------------------------------------------------
  launchClip(trackId: TrackId, slotIndex: number): void
  stopClip(trackId: TrackId, slotIndex: number): void
  setArmedClip(trackId: TrackId, slotIndex: number): void

  /**
   * Trigger any clip on a track, independent of Session View slots.
   */
  triggerClip(trackId: TrackId, clip: Clip): TriggerHandle
  triggerNote(trackId: TrackId, clip: Clip, semitones: number, velocity: number): TriggerHandle
  stopTrigger(handle: TriggerHandle): void
  stopAllTriggers(): void

  // ---- mixer -----------------------------------------------------------
  setTrackParam(trackId: TrackId, param: TrackParam, value: number): void
  setTrackAudibility(trackId: TrackId, audible: boolean): void
  /** Remove a track entirely: stop its audio and drop its chain. */
  removeTrack(trackId: TrackId): void

  // ---- insert effects --------------------------------------------------
  addEffect(trackId: TrackId, type: EffectId): EffectInstance
  removeEffect(trackId: TrackId, effectId: string): void
  setEffectParam(trackId: TrackId, effectId: string, paramId: string, value: number): void
  setEffectEnabled(trackId: TrackId, effectId: string, enabled: boolean): void
  moveEffect(trackId: TrackId, effectId: string, delta: number): void

  // ---- sequencer -------------------------------------------------------
  setTrackSequencer(trackId: TrackId, sequencer: TrackSequencer | null): void

  // ---- project sync ----------------------------------------------------
  /**
   * Replace the engine's project document without stopping playback.
   */
  syncProject(project: Project): void

  // ---- automation ------------------------------------------------------
  /**
   * Replace the automation lanes for a track+device+param.
   */
  setAutomationLane(trackId: TrackId, deviceId: string, paramId: string, points: AutomationLane['points']): void
  /** Remove an automation lane entirely. */
  removeAutomationLane(laneId: string): void

  // ---- live microphone --------------------------------------------------
  requestMicrophone(trackId: TrackId): Promise<void>
  stopMicrophone(trackId: TrackId): void
  isMicOpen(trackId: TrackId): boolean

  // ---- audio ------------------------------------------------------------
  decodeAsset(file: File): Promise<AudioAsset>

  startRecording(): Promise<void>
  stopRecording(): Promise<AudioAsset | null>
  isRecording(): boolean
  getRecordedSeconds(): number

  // ---- render -----------------------------------------------------------
  /**
   * Render the current project to a stereo WAV buffer offline.
   * Resolves with { buffer, sampleRate } or null on failure.
   */
  renderToWav(): Promise<{ buffer: ArrayBuffer; sampleRate: number } | null>

  // ---- events ----------------------------------------------------------
  /** Subscribe to an engine event. Returns an unsubscribe function. */
  on<K extends keyof EngineEvents>(event: K, handler: EngineEvents[K]): () => void
}
