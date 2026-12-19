/**
 * DooDooDaw - The UI/engine boundary.
 *
 * THIS IS THE MOST IMPORTANT FILE IN THE PROJECT.
 *
 * The UI depends on this interface and never on an implementation. Phase 1
 * uses WebAudioEngine; Phase 2 introduces NativeEngine (Rust via Tauri) behind
 * the same contract, with no change to the UI layer.
 *
 * See docs/DECISIONS.md AD-001.
 */

import type { AssetId, AudioAsset, Clip, EffectId, EffectInstance, Project, TrackId, TrackSequencer } from '../types'

/** Opaque handle returned by triggerClip, used to stop that specific voice. */
export type TriggerHandle = string

export type ClipPlaybackState = 'stopped' | 'triggered' | 'playing'

export interface TransportSnapshot {
  playing: boolean
  bpm: number
  /** Playhead position in beats since the start of the project. */
  positionBeats: number
}

export interface TrackMeter {
  peak: number
  rms: number
}

export type TrackParam = 'volume' | 'pan'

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

  // ---- clips -----------------------------------------------------------
  launchClip(trackId: TrackId, slotIndex: number): void
  stopClip(trackId: TrackId, slotIndex: number): void
  setArmedClip(trackId: TrackId, slotIndex: number): void

  /**
   * Trigger any clip on a track, independent of Session View slots. This is
   * what pads and the Arrangement use. The handle is required to stop it,
   * because the same clip can be triggered several times at once.
   */
  triggerClip(trackId: TrackId, clip: Clip): TriggerHandle
  /**
   * Trigger a voice at a specific pitch. `semitones` is an offset from the
   * voice's base pitch, used by the step sequencer.
   */
  triggerNote(trackId: TrackId, clip: Clip, semitones: number, velocity: number): TriggerHandle
  stopTrigger(handle: TriggerHandle): void

  /** Release every voice started through triggerClip. */
  stopAllTriggers(): void

  // ---- mixer -----------------------------------------------------------
  setTrackParam(trackId: TrackId, param: TrackParam, value: number): void
  setTrackAudibility(trackId: TrackId, audible: boolean): void
  /** Set the master bus gain (linear, 1 = unity). */
  setMasterVolume(value: number): void
  /** Remove a track entirely: stop its audio and drop its chain. */
  removeTrack(trackId: TrackId): void
  /** Turn the metronome (bar-accented click) on or off. */
  setMetronome(enabled: boolean): void

  // ---- insert effects --------------------------------------------------

  /** Append an effect to a track's insert chain and return its instance. */
  addEffect(trackId: TrackId, type: EffectId): EffectInstance
  removeEffect(trackId: TrackId, effectId: string): void
  setEffectParam(trackId: TrackId, effectId: string, paramId: string, value: number): void
  setEffectEnabled(trackId: TrackId, effectId: string, enabled: boolean): void

  /**
   * Push sequencer edits into the engine.
   *
   * The engine keeps its own copy of the project (AD-001), so the mixer and
   * the sequencer are mirrored here rather than reloading the whole project
   * on every click.
   */
  setTrackSequencer(trackId: TrackId, sequencer: TrackSequencer | null): void

  /**
   * Mirror tempo and the quantise grid into the engine.
   *
   * Without this, a tempo edit changes the number on screen and leaves the
   * clock at the old tempo. While playing, the clock stays on the current beat.
   */
  setTransportSettings(bpm: number, gridBeats: number): void

  /**
   * Replace the engine's project document without stopping playback.
   *
   * Slots, arrangement clips and new tracks live in React until this runs.
   * Reloading the whole project would cut the audio. New tracks gain a chain;
   * existing chains are left in place.
   */
  syncProject(project: Project): void

  /** Move an effect up or down the chain. delta is -1 or +1. */
  moveEffect(trackId: TrackId, effectId: string, delta: number): void

  // ---- live microphone --------------------------------------------------

  /** Open the browser microphone and route it into a track chain. */
  requestMicrophone(trackId: TrackId): Promise<void>
  stopMicrophone(trackId: TrackId): void
  isMicOpen(trackId: TrackId): boolean

  // ---- audio ------------------------------------------------------------

  /**
   * Decode an imported audio file into a playable asset.
   * The engine owns the AudioContext, so decoding lives behind the interface.
   */
  decodeAsset(file: File): Promise<AudioAsset>

  /**
   * Encode an asset's decoded buffer as a WAV file.
   *
   * The UI passes only the asset id; the buffer stays engine-side (AD-001).
   * Returns null when the asset is unknown or its buffer is not in
   * memory (for example after reloading a saved project).
   */
  exportAssetAsWav(assetId: AssetId): Blob | null

  /**
   * Capture everything the master bus plays.
   *
   * This exists so a live performance can be grabbed and reused. In the
   * prototype it captures at native quality but the capture itself is limited
   * by the Web Audio backend; Phase 2 moves it to the native engine.
   */
  startRecording(): Promise<void>
  /** Resolves to the captured audio, or null when nothing was recorded. */
  stopRecording(): Promise<AudioAsset | null>
  isRecording(): boolean
  /** Seconds captured so far, for the on-screen counter. */
  getRecordedSeconds(): number

  // ---- events ----------------------------------------------------------
  /** Subscribe to an engine event. Returns an unsubscribe function. */
  on<K extends keyof EngineEvents>(event: K, handler: EngineEvents[K]): () => void
}