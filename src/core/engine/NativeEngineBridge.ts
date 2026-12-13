/**
 * DooDooDaw - Native engine bridge (Tauri).
 *
 * Implements the `DddEngine` contract by forwarding commands to the Rust
 * backend through Tauri IPC. The UI layer (`src/ui/`) never changes: it only
 * depends on `DddEngine` from `Engine.ts`.
 */

import { invoke } from '@tauri-apps/api/core'
import type {
  AudioAsset,
  AutomationPoint,
  Clip,
  EffectId,
  EffectInstance,
  Project,
  TrackId,
  TrackSequencer,
} from '../types'
import type {
  DddEngine,
  EngineEvents,
  TrackParam,
  TransportSnapshot,
  TriggerHandle,
} from './Engine'

export class NativeEngineBridge implements DddEngine {
  // ---- lifecycle -------------------------------------------------------

  async init(): Promise<void> {
    await invoke('cmd_init')
  }

  async loadProject(project: Project): Promise<void> {
    await invoke('cmd_load_project', { project })
  }

  async dispose(): Promise<void> {
    // The audio stream is dropped when the window closes.
  }

  // ---- transport -------------------------------------------------------

  async play(sceneIndex?: number): Promise<void> {
    await invoke('cmd_play', { scene: sceneIndex ?? null })
  }

  stop(): void {
    void invoke('cmd_stop')
  }

  getTransportSnapshot(): TransportSnapshot {
    return { playing: false, bpm: 120, positionBeats: 0 }
  }

  setTransportSettings(bpm: number, _gridBeats: number): void {
    void invoke('cmd_set_track_param', { trackId: 'master', param: 'tempo', value: bpm })
    // Nota: el tempo y la rejilla se manejan a través del proyecto en Rust.
  }

  setMetronome(enabled: boolean): void {
    void invoke('cmd_toggle_metronome', { enabled })
  }

  setMasterVolume(value: number): void {
    void invoke('cmd_set_master_volume', { value })
  }

  // ---- clips -----------------------------------------------------------

  launchClip(trackId: TrackId, slotIndex: number): void {
    void invoke('cmd_launch_clip', { trackId, slotIndex })
  }

  stopClip(trackId: TrackId, slotIndex: number): void {
    void invoke('cmd_stop_clip', { trackId, slotIndex })
  }

  setArmedClip(_trackId: TrackId, _slotIndex: number): void {
    // Phase 2: global-arm launching arrives with the transport rework.
  }

  triggerClip(_trackId: TrackId, _clip: Clip): TriggerHandle {
    throw new Error('triggerClip no está implementado en el puente nativo todavía.')
  }

  triggerNote(
    _trackId: TrackId,
    _clip: Clip,
    _semitones: number,
    _velocity: number,
  ): TriggerHandle {
    throw new Error('triggerNote no está implementado en el puente nativo todavía.')
  }

  stopTrigger(_handle: TriggerHandle): void {
    // no-op
  }

  stopAllTriggers(): void {
    // no-op
  }

  // ---- mixer -----------------------------------------------------------

  setTrackParam(trackId: TrackId, param: TrackParam, value: number): void {
    void invoke('cmd_set_track_param', { trackId, param, value })
  }

  setTrackMute(trackId: TrackId, muted: boolean): void {
    void invoke('cmd_set_track_mute', { trackId, muted })
  }

  setTrackSolo(trackId: TrackId, solo: boolean): void {
    void invoke('cmd_set_track_solo', { trackId, solo })
  }

  setTrackAudibility(_trackId: TrackId, _audible: boolean): void {
    // Resuelto en el motor Rust con mute/solo.
  }

  removeTrack(_trackId: TrackId): void {
    // Pendiente en Fase 2.
  }

  // ---- insert effects --------------------------------------------------

  addEffect(_trackId: TrackId, type: EffectId): EffectInstance {
    return { id: crypto.randomUUID(), type, enabled: true, params: {}, folded: false }
  }

  removeEffect(trackId: TrackId, effectId: string): void {
    void invoke('cmd_remove_effect', { trackId, effectId })
  }

  setEffectParam(trackId: TrackId, effectId: string, paramId: string, value: number): void {
    void invoke('cmd_set_effect_param', { trackId, effectId, paramId, value })
  }

  setEffectEnabled(trackId: TrackId, effectId: string, enabled: boolean): void {
    void invoke('cmd_set_effect_enabled', { trackId, effectId, enabled })
  }

  setTrackSequencer(_trackId: TrackId, _sequencer: TrackSequencer | null): void {
    // Pendiente en Fase 2.
  }

  syncProject(_project: Project): void {
    // Pendiente en Fase 2.
  }

  moveEffect(_trackId: TrackId, _effectId: string, _delta: number): void {
    // Pendiente en Fase 2.
  }

  // ---- automation ------------------------------------------------------

  setAutomationLane(
    trackId: TrackId,
    deviceId: string,
    paramId: string,
    points: AutomationPoint[],
  ): void {
    void invoke('cmd_set_automation_lane', { trackId, deviceId, paramId, points })
  }

  removeAutomationLane(laneId: string): void {
    void invoke('cmd_remove_automation_lane', { laneId })
  }

  // ---- live microphone --------------------------------------------------

  async requestMicrophone(_trackId: TrackId): Promise<void> {
    throw new Error('El micrófono requiere permisos de sistema; pendiente en Fase 2.')
  }

  stopMicrophone(_trackId: TrackId): void {
    // no-op
  }

  isMicOpen(_trackId: TrackId): boolean {
    return false
  }

  // ---- audio -----------------------------------------------------------

  async decodeAsset(_file: File): Promise<AudioAsset> {
    throw new Error('decodeAsset no está implementado en el puente nativo todavía.')
  }

  async startRecording(): Promise<void> {
    throw new Error('Grabación nativa pendiente en Fase 2.')
  }

  async stopRecording(): Promise<AudioAsset | null> {
    return null
  }

  isRecording(): boolean {
    return false
  }

  getRecordedSeconds(): number {
    return 0
  }

  // ---- render -----------------------------------------------------------

  async renderToWav(): Promise<{ buffer: ArrayBuffer; sampleRate: number } | null> {
    const result = await invoke<Option<[Uint8Array, number]>>('cmd_render_to_wav')
    if (!result) return null
    const [bytes, sampleRate] = result
    return { buffer: bytes.buffer as ArrayBuffer, sampleRate }
  }

  // ---- events ----------------------------------------------------------

  on<K extends keyof EngineEvents>(_event: K, _handler: EngineEvents[K]): () => void {
    // Los eventos del motor nativo llegarán por Tauri listen; por ahora no hay
    // streaming de eventos, así que la suscripción es un no-op reversible.
    return () => {}
  }
}

type Option<T> = T | null
