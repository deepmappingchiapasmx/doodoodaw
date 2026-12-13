/**
 * DooDooDaw - Phase 1 engine (professional Web Audio API implementation).
 *
 * Prototype audio engine built on the Web Audio API. Implements the full
 * DddEngine contract: mixer with sends/returns/groups, automation,
 * warp markers, MIDI clips, render to WAV, and undo/redo snapshots.
 *
 * This is NOT production audio for live use (see AD-004). It serves to
 * validate the UI and workflow before the native Rust engine replaces it.
 */

import type {
  AudioAsset,
  AutomationLaneId,
  AutomationPoint,
  Clip,
  EffectId,
  EffectInstance,
  Project,
  TrackId,
  SynthVoice,
  Track,
  TrackSequencer,
} from '../types'
import type {
  DddEngine,
  EngineEvents,
  TransportSnapshot,
  TriggerHandle,
} from './Engine'
import { computePeaks } from '../audio/assets'
import { createEffectInstance, createEffectNodes } from '../audio/effects'
import {
  DEFAULT_MASTER_VOLUME,
  DEFAULT_MASTER_CEILING_DB,
  VOICE_LABELS,
  createId,
  getSlot,
  isTrackAudible,
} from '../types'
import {
  LOOKAHEAD_SEC,
  SCHEDULER_INTERVAL_MS,
  beatToContextTime,
  clipLengthSeconds,
  contextTimeToBeat,
  arrangementWindow,
  initialStepIndex,
  nextGridTime,
  planSteps,
  resolveArp,
  stepHit,
} from './scheduler'

const RECORDER_WORKLET_URL = '/ddd-recorder.worklet.js'

// ---- voice table --------------------------------------------------------

interface VoiceSpec {
  waveform?: OscillatorType
  frequency?: number
  detune?: number
  pitchEnvelope?: { from: number; to: number; time: number }
  filterHz?: number
  filterType?: BiquadFilterType
  filterQ?: number
  noise?: boolean
  noiseMix?: number
  noiseMixBeforeFilter?: boolean
  attack: number
  decay: number
  sustain: number
  release: number
}

const VOICES: Record<SynthVoice, VoiceSpec> = {
  kick: { waveform: 'sine', frequency: 60, pitchEnvelope: { from: 150, to: 45, time: 0.09 }, attack: 0.002, decay: 0.34, sustain: 0, release: 0.06 },
  snare: { waveform: 'triangle', frequency: 190, noiseMix: 0.7, noiseMixBeforeFilter: true, filterHz: 1400, filterType: 'highpass', attack: 0.001, decay: 0.18, sustain: 0, release: 0.06 },
  clap: { noise: true, filterHz: 1500, filterType: 'bandpass', filterQ: 1.4, attack: 0.004, decay: 0.22, sustain: 0, release: 0.08 },
  hat: { noise: true, filterHz: 8000, filterType: 'highpass', attack: 0.001, decay: 0.05, sustain: 0, release: 0.02 },
  openHat: { noise: true, filterHz: 7000, filterType: 'highpass', attack: 0.001, decay: 0.38, sustain: 0, release: 0.1 },
  rim: { waveform: 'triangle', frequency: 450, noiseMix: 0.45, noiseMixBeforeFilter: true, filterHz: 2200, filterType: 'bandpass', filterQ: 3, attack: 0.001, decay: 0.045, sustain: 0, release: 0.02 },
  tomLow: { waveform: 'sine', frequency: 110, pitchEnvelope: { from: 160, to: 70, time: 0.12 }, attack: 0.002, decay: 0.32, sustain: 0, release: 0.06 },
  tomMid: { waveform: 'sine', frequency: 170, pitchEnvelope: { from: 240, to: 100, time: 0.1 }, attack: 0.002, decay: 0.26, sustain: 0, release: 0.05 },
  tomHigh: { waveform: 'sine', frequency: 250, pitchEnvelope: { from: 340, to: 150, time: 0.08 }, attack: 0.002, decay: 0.2, sustain: 0, release: 0.04 },
  crash: { noise: true, filterHz: 5000, filterType: 'highpass', attack: 0.002, decay: 1.3, sustain: 0.12, release: 0.5 },
  ride: { waveform: 'square', frequency: 820, noiseMix: 0.5, noiseMixBeforeFilter: true, filterHz: 6000, filterType: 'highpass', attack: 0.001, decay: 0.9, sustain: 0.1, release: 0.3 },
  shaker: { noise: true, filterHz: 9000, filterType: 'highpass', attack: 0.008, decay: 0.09, sustain: 0, release: 0.03 },
  cowbell: { waveform: 'square', frequency: 555, detune: 1200, filterHz: 2200, filterType: 'bandpass', filterQ: 2, attack: 0.002, decay: 0.24, sustain: 0, release: 0.05 },
  congaLow: { waveform: 'sine', frequency: 190, pitchEnvelope: { from: 260, to: 160, time: 0.08 }, attack: 0.002, decay: 0.28, sustain: 0, release: 0.06 },
  congaHigh: { waveform: 'sine', frequency: 420, pitchEnvelope: { from: 560, to: 380, time: 0.05 }, noiseMix: 0.22, noiseMixBeforeFilter: true, filterHz: 2600, filterType: 'highpass', attack: 0.001, decay: 0.16, sustain: 0, release: 0.04 },
  bongo: { waveform: 'sine', frequency: 360, pitchEnvelope: { from: 480, to: 300, time: 0.05 }, attack: 0.002, decay: 0.18, sustain: 0, release: 0.05 },
  clave: { waveform: 'square', frequency: 1250, attack: 0.001, decay: 0.07, sustain: 0, release: 0.02 },
  timbale: { waveform: 'triangle', frequency: 520, pitchEnvelope: { from: 700, to: 440, time: 0.04 }, noiseMix: 0.35, noiseMixBeforeFilter: true, filterHz: 3200, filterType: 'highpass', attack: 0.001, decay: 0.2, sustain: 0, release: 0.06 },
  tambora: { waveform: 'sine', frequency: 95, pitchEnvelope: { from: 140, to: 60, time: 0.07 }, attack: 0.002, decay: 0.22, sustain: 0, release: 0.05 },
  guiro: { noise: true, filterHz: 2800, filterType: 'bandpass', filterQ: 2, attack: 0.004, decay: 0.12, sustain: 0, release: 0.03 },
  brushSnare: { noise: true, filterHz: 3200, filterType: 'bandpass', filterQ: 1.2, attack: 0.003, decay: 0.12, sustain: 0, release: 0.04 },
  sub: { waveform: 'sine', frequency: 42, filterHz: 220, filterType: 'lowpass', attack: 0.012, decay: 0.4, sustain: 0.7, release: 0.15 },
  bass: { waveform: 'sawtooth', frequency: 55, filterHz: 420, filterType: 'lowpass', filterQ: 6, attack: 0.01, decay: 0.3, sustain: 0.55, release: 0.12 },
  reese: { waveform: 'sawtooth', frequency: 48, detune: 26, filterHz: 760, filterType: 'lowpass', filterQ: 3, attack: 0.02, decay: 0.4, sustain: 0.6, release: 0.2 },
  acid: { waveform: 'sawtooth', frequency: 55, filterHz: 900, filterType: 'lowpass', filterQ: 9, attack: 0.004, decay: 0.22, sustain: 0.35, release: 0.08 },
  piano: { waveform: 'triangle', frequency: 220, noiseMix: 0.06, filterHz: 4200, filterType: 'lowpass', attack: 0.003, decay: 0.85, sustain: 0.08, release: 0.3 },
  rhodes: { waveform: 'sine', frequency: 220, detune: 1200, filterHz: 3000, filterType: 'lowpass', attack: 0.004, decay: 0.7, sustain: 0.22, release: 0.35 },
  marimba: { waveform: 'sine', frequency: 440, detune: 2400, attack: 0.002, decay: 0.16, sustain: 0, release: 0.1 },
  vibraphone: { waveform: 'sine', frequency: 440, detune: 700, attack: 0.003, decay: 1, sustain: 0, release: 0.45 },
  organ: { waveform: 'square', frequency: 220, detune: 4, filterHz: 2400, filterType: 'lowpass', attack: 0.012, decay: 0.1, sustain: 0.85, release: 0.08 },
  pad: { waveform: 'sawtooth', frequency: 220, detune: 9, filterHz: 1800, filterType: 'lowpass', attack: 0.3, decay: 0.5, sustain: 0.7, release: 0.7 },
  strings: { waveform: 'sawtooth', frequency: 165, detune: 13, filterHz: 2200, filterType: 'lowpass', attack: 0.2, decay: 0.4, sustain: 0.65, release: 0.5 },
  lead: { waveform: 'square', frequency: 330, filterHz: 2600, filterType: 'lowpass', attack: 0.02, decay: 0.25, sustain: 0.45, release: 0.2 },
  pluck: { waveform: 'triangle', frequency: 440, filterHz: 3200, filterType: 'lowpass', attack: 0.005, decay: 0.2, sustain: 0, release: 0.1 },
  brass: { waveform: 'sawtooth', frequency: 146, detune: 6, noiseMix: 0.08, noiseMixBeforeFilter: true, filterHz: 1500, filterType: 'lowpass', attack: 0.05, decay: 0.3, sustain: 0.6, release: 0.25 },
  flute: { waveform: 'sine', frequency: 523, noiseMix: 0.1, noiseMixBeforeFilter: true, filterHz: 3000, filterType: 'lowpass', attack: 0.07, decay: 0.2, sustain: 0.75, release: 0.15 },
  choir: { waveform: 'sawtooth', frequency: 261, detune: 8, filterHz: 1200, filterType: 'lowpass', attack: 0.25, decay: 0.4, sustain: 0.75, release: 0.55 },
  bells: { waveform: 'sine', frequency: 880, detune: 1500, attack: 0.002, decay: 1.2, sustain: 0, release: 0.5 },
  acidLead: { waveform: 'square', frequency: 220, filterHz: 1900, filterType: 'lowpass', filterQ: 7, attack: 0.004, decay: 0.18, sustain: 0.3, release: 0.06 },
  stab: { waveform: 'sawtooth', frequency: 196, filterHz: 2100, filterType: 'lowpass', filterQ: 3, attack: 0.003, decay: 0.2, sustain: 0.25, release: 0.12 },
}

// ---- internal structures ------------------------------------------------

interface BuiltEffect {
  id: string
  type: EffectId
  bypass: GainNode
  setParam: (paramId: string, value: number) => void
  dispose: () => void
}

interface TrackChain {
  input: GainNode
  effects: BuiltEffect[]
  gain: GainNode
  panner: StereoPannerNode
  analyser: AnalyserNode
  smoothedPeak: number
  smoothedRms: number
  storedVolume: number
  sendGains: Map<string, GainNode>
}

interface VoiceHandle {
  stop: () => void
  stopAt: (at: number) => void
  nextLoopTime: number
  startTime: number
  endTime: number
}

const NO_VOICE: VoiceHandle = {
  stop: () => {},
  stopAt: () => {},
  nextLoopTime: 0,
  startTime: 0,
  endTime: 0,
}

interface PlayingClip {
  trackId: TrackId
  slotIndex: number
  voices: VoiceHandle[]
  nextLoopTime: number
}

interface Voice {
  sources: AudioScheduledSourceNode[]
  source: AudioScheduledSourceNode
  output: AudioNode
  schedule: (startTime: number, duration: number) => void
  release: number
}

export class WebAudioEngine implements DddEngine {
  private ctx: AudioContext | null = null
  private masterGain: GainNode | null = null
  private masterAnalyser: AnalyserNode | null = null
  private masterSmoothedPeak = 0
  private masterSmoothedRms = 0
  private masterLimiter: DynamicsCompressorNode | null = null
  private masterCeilingGain: GainNode | null = null

  private project: Project | null = null
  private chains = new Map<TrackId, TrackChain>()
  private returnChains = new Map<string, TrackChain>()

  private playing = false
  private metronome = false
  private startCtxTime = 0
  private startBeat = 0

  private activeClips = new Map<string, PlayingClip>()
  private arrangementFired = new Set<string>()
  private arrangementVoices: { trackId: TrackId; voice: VoiceHandle }[] = []
  private arrangementResumeAt = new Map<TrackId, number>()
  private queuedClipStates: {
    trackId: TrackId
    slotIndex: number
    state: 'stopped' | 'triggered' | 'playing'
    at: number
  }[] = []
  private triggers = new Map<TriggerHandle, VoiceHandle>()
  private scheduledNotes: VoiceHandle[] = []
  private nextStepRaw: number | null = null
  private nextMetronomeBeat: number | null = null
  private paintedRaw = -1
  private micStreams = new Map<TrackId, MediaStream>()
  private micNodes = new Map<TrackId, MediaStreamAudioSourceNode>()
  private triggerCounter = 0
  private rafId: number | null = null
  private schedulerId: number | null = null
  private frame = 0
  private meterBuf: Float32Array = new Float32Array(2048)

  private handlers = new Map<keyof EngineEvents, Set<(...args: never[]) => void>>()

  private recorderNode: AudioWorkletNode | null = null
  private recording = false
  private recordStartCtxTime = 0
  private stopRecordingResolve: ((buffer: AudioBuffer | null) => void) | null = null

  // ---- lifecycle -------------------------------------------------------

  async init(): Promise<void> {
    if (this.ctx) return
    const Ctor: typeof AudioContext =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
    this.ctx = new Ctor()
    this.masterGain = this.ctx.createGain()
    this.masterGain.gain.value = DEFAULT_MASTER_VOLUME

    this.masterLimiter = this.ctx.createDynamicsCompressor()
    this.masterLimiter.threshold.value = -1
    this.masterLimiter.knee.value = 0
    this.masterLimiter.ratio.value = 100
    this.masterLimiter.attack.value = 0.001
    this.masterLimiter.release.value = 0.1

    this.masterCeilingGain = this.ctx.createGain()
    this.masterCeilingGain.gain.value = Math.pow(10, DEFAULT_MASTER_CEILING_DB / 20)

    this.masterAnalyser = this.ctx.createAnalyser()
    this.masterAnalyser.fftSize = 2048

    this.masterGain.connect(this.masterLimiter)
    this.masterLimiter.connect(this.masterCeilingGain)
    this.masterCeilingGain.connect(this.masterAnalyser)
    this.masterAnalyser.connect(this.ctx.destination)

    this.startTickLoop()
  }

  async loadProject(project: Project): Promise<void> {
    this.project = project
    this.queuedClipStates = []
    this.stopAllClips()
    this.stopArrangement()
    this.stopScheduledNotes()
    this.nextStepRaw = null
    this.nextMetronomeBeat = null
    this.paintedRaw = -1
    this.playing = false
    this.rebuildChains(project)
    this.syncMasterVolume(project)
    this.emitTransport()
  }

  async dispose(): Promise<void> {
    this.queuedClipStates = []
    this.stopAllClips()
    for (const id of [...this.micStreams.keys()]) this.stopMicrophone(id)
    this.recorderNode?.disconnect()
    this.recorderNode = null
    this.recording = false
    this.masterAnalyser?.disconnect()
    this.masterAnalyser = null
    this.masterLimiter?.disconnect()
    this.masterLimiter = null
    this.masterCeilingGain?.disconnect()
    this.masterCeilingGain = null
    this.masterGain?.disconnect()
    this.masterGain = null
    this.stopScheduledNotes()
    if (this.schedulerId !== null) {
      clearInterval(this.schedulerId)
      this.schedulerId = null
    }
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId)
      this.rafId = null
    }
    await this.ctx?.close()
    this.ctx = null
    this.chains.clear()
    this.returnChains.clear()
  }

  // ---- transport -------------------------------------------------------

  async play(sceneIndex?: number): Promise<void> {
    const ctx = this.ctx
    const project = this.project
    if (!ctx || !project) return
    if (ctx.state === 'suspended') await ctx.resume()
    if (!this.playing) this.beginTransport()

    if (typeof sceneIndex === 'number') {
      const when = this.nextLaunchTime()
      for (const track of project.tracks) {
        if (getSlot(project, track.id, sceneIndex)) this.launchClip(track.id, sceneIndex, false)
        else this.stopTrackClips(track.id, when)
      }
    }
    this.scheduleAhead()
  }

  private beginTransport(): void {
    const ctx = this.ctx
    if (!ctx || this.playing) return
    this.startCtxTime = ctx.currentTime
    this.startBeat = this.loopOrigin()
    this.playing = true
    this.paintedRaw = -1
    this.arrangementFired.clear()
    this.nextStepRaw = initialStepIndex(this.currentBeat(), this.gridBeats())
    this.nextMetronomeBeat = Math.ceil(this.currentBeat() - 1e-9)
    this.scheduleAhead()
    this.emitTransport()
  }

  stop(): void {
    if (!this.playing) return
    this.playing = false
    this.nextStepRaw = null
    this.nextMetronomeBeat = null
    this.queuedClipStates = []
    this.cancelFutureSequencerNotes()
    this.stopAllClips()
    this.stopArrangement()
    this.emitTransport()
  }

  getTransportSnapshot(): TransportSnapshot {
    const bpm = this.project?.bpm ?? 120
    return { playing: this.playing, bpm, positionBeats: this.playing ? this.currentBeat() : this.startBeat }
  }

  setTransportSettings(bpm: number, gridBeats: number): void {
    const project = this.project
    const ctx = this.ctx
    if (!project) return
    const safeBpm = Math.min(999, Math.max(1, bpm))
    const safeGrid = Math.min(16, Math.max(0.0625, gridBeats))
    const bpmChanged = Math.abs(project.bpm - safeBpm) > 0.0001
    const gridChanged = Math.abs(project.scale.gridBeats - safeGrid) > 0.0000001
    if (!bpmChanged && !gridChanged) return

    if (this.playing && ctx && bpmChanged) {
      const beat = this.currentBeat()
      this.startBeat = beat
      this.startCtxTime = ctx.currentTime
    }

    this.project = {
      ...project,
      bpm: safeBpm,
      scale: { ...project.scale, gridBeats: safeGrid },
    }

    if (this.playing) this.rewindScheduler()
  }

  setMetronome(enabled: boolean): void {
    this.metronome = enabled
    if (enabled && this.playing) {
      this.nextMetronomeBeat = Math.ceil(this.currentBeat() - 1e-9)
      this.scheduleAhead()
    }
  }

  setMasterVolume(value: number): void {
    const ctx = this.ctx
    if (!ctx || !this.masterGain) return
    this.masterGain.gain.setTargetAtTime(Math.min(2, Math.max(0, value)), ctx.currentTime, 0.01)
  }
  // ---- clips -----------------------------------------------------------

  launchClip(trackId: TrackId, slotIndex: number, schedule = true): void {
    const project = this.project
    const ctx = this.ctx
    if (!project || !ctx) return
    const clip = getSlot(project, trackId, slotIndex)
    if (!clip) return
    if (ctx.state === 'suspended') {
      void ctx.resume().then(() => this.launchClip(trackId, slotIndex, schedule))
      return
    }
    const idle = !this.playing
    if (idle) this.beginTransport()
    const when = idle ? ctx.currentTime : this.nextLaunchTime()
    this.stopTrackClips(trackId, when)
    this.dropQueuedClip(trackId, slotIndex)
    const voice = this.spawnVoice(trackId, clip, 1, 1, when)
    if (voice === NO_VOICE) return
    this.activeClips.set(`${trackId}:${slotIndex}`, {
      trackId, slotIndex, voices: [voice], nextLoopTime: voice.nextLoopTime,
    })
    const now = ctx.currentTime
    if (when > now + 0.03) {
      this.emit('clipStateChange', trackId, slotIndex, 'triggered')
      this.queueClipState(trackId, slotIndex, 'playing', when)
    } else {
      this.emit('clipStateChange', trackId, slotIndex, 'playing')
    }
    this.scheduleLoops()
    if (schedule) this.scheduleAhead()
  }

  stopClip(trackId: TrackId, slotIndex: number): void {
    const ctx = this.ctx
    if (!ctx) return
    const key = `${trackId}:${slotIndex}`
    if (!this.activeClips.has(key)) return
    const when = this.playing ? this.nextLaunchTime() : ctx.currentTime
    this.releaseClipAt(trackId, slotIndex, when)
    this.dropQueuedClip(trackId, slotIndex)
    this.queueClipState(trackId, slotIndex, 'stopped', when)
    this.releaseArrangement(trackId, when)
  }

  setArmedClip(trackId: TrackId, slotIndex: number): void {
    this.emit('clipStateChange', trackId, slotIndex, 'triggered')
  }

  triggerNote(trackId: TrackId, clip: Clip, semitones: number, velocity: number): TriggerHandle {
    const handle = `trg-${this.triggerCounter}`
    this.triggerCounter += 1
    const ratio = Math.pow(2, semitones / 12)
    const amp = Math.min(1, Math.max(0.05, velocity))
    this.triggers.set(handle, this.spawnVoice(trackId, clip, ratio, amp))
    return handle
  }

  triggerClip(trackId: TrackId, clip: Clip): TriggerHandle {
    const handle = `trg-${this.triggerCounter}`
    this.triggerCounter += 1
    this.triggers.set(handle, this.spawnVoice(trackId, clip))
    return handle
  }

  stopTrigger(handle: TriggerHandle): void {
    const voice = this.triggers.get(handle)
    if (!voice) return
    voice.stop()
    this.triggers.delete(handle)
  }

  stopAllTriggers(): void {
    for (const voice of this.triggers.values()) voice.stop()
    this.triggers.clear()
    this.stopScheduledNotes()
  }
  private spawnVoice(trackId: TrackId, clip: Clip, pitchRatio = 1, velocity = 1, when?: number): VoiceHandle {
    const ctx = this.ctx
    const project = this.project
    const chain = this.chains.get(trackId)
    if (!ctx || !project || !chain) return NO_VOICE

    const lengthSeconds = clipLengthSeconds(clip.lengthBeats, project.bpm)
    const start = when ?? ctx.currentTime

    const voice = this.createVoice(ctx, clip, pitchRatio, velocity)
    const gate = ctx.createGain()
    voice.output.connect(gate)
    gate.connect(chain.input)

    voice.schedule(start, lengthSeconds)
    for (const src of voice.sources) src.start(start)
    const stopAt = start + lengthSeconds + voice.release + 0.05
    for (const src of voice.sources) src.stop(stopAt)

    const cut = (at?: number): void => {
      const now = ctx.currentTime
      const when2 = at ?? now
      const cancel = at === undefined || start >= when2 - 0.0005
      try {
        gate.gain.cancelScheduledValues(when2)
        gate.gain.setValueAtTime(0, cancel ? now : when2)
      } catch { /* The gate is already gone. */ }
      if (cancel) {
        try { gate.disconnect() } catch { /* Already disconnected. */ }
      }
    }

    return {
      stop: () => cut(),
      stopAt: (at: number) => cut(at),
      nextLoopTime: start + lengthSeconds,
      startTime: start,
      endTime: stopAt,
    }
  }

  // ---- mixer -----------------------------------------------------------

  setTrackParam(trackId: TrackId, param: 'volume' | 'pan' | 'send', value: number): void {
    const chain = this.chains.get(trackId)
    if (!chain) return
    if (param === 'volume') {
      chain.storedVolume = value
      this.applyGain(chain)
    }
    if (param === 'pan') chain.panner.pan.value = Math.min(1, Math.max(-1, value))
  }

  setTrackAudibility(trackId: TrackId, audible: boolean): void {
    const chain = this.chains.get(trackId)
    if (!chain || !this.project) return
    const track = this.project.tracks.find((t) => t.id === trackId)
    if (!track) return
    chain.gain.gain.value = audible ? chain.storedVolume : 0
    this.emit('trackChange', trackId)
  }

  removeTrack(trackId: TrackId): void {
    for (const [key, entry] of this.activeClips) {
      if (entry.trackId !== trackId) continue
      for (const voice of entry.voices) voice.stop()
      this.activeClips.delete(key)
    }
    this.arrangementVoices = this.arrangementVoices.filter((item) => {
      if (item.trackId !== trackId) return true
      item.voice.stop()
      return false
    })
    this.stopMicrophone(trackId)
    const chain = this.chains.get(trackId)
    if (!chain) return
    for (const effect of chain.effects) effect.dispose()
    chain.input.disconnect()
    chain.gain.disconnect()
    chain.panner.disconnect()
    chain.analyser.disconnect()
    this.chains.delete(trackId)
  }

  // ---- audio ------------------------------------------------------------

  async decodeAsset(file: File): Promise<AudioAsset> {
    if (!this.ctx) await this.init()
    const ctx = this.ctx
    if (!ctx) throw new Error('No hay contexto de audio disponible.')
    const arrayBuffer = await file.arrayBuffer()
    const buffer = await ctx.decodeAudioData(arrayBuffer)
    return {
      id: createId(),
      name: file.name,
      durationSeconds: buffer.duration,
      sampleRate: buffer.sampleRate,
      channels: buffer.numberOfChannels,
      peaks: computePeaks(buffer),
      buffer,
    }
  }

  async requestMicrophone(trackId: TrackId): Promise<void> {
    const ctx = this.ctx
    const chain = this.chains.get(trackId)
    if (!ctx || !chain) throw new Error('Pista no encontrada.')
    if (this.micStreams.has(trackId)) return

    const stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
      video: false,
    })

    const source = ctx.createMediaStreamSource(stream)
    const trim = ctx.createGain()
    trim.gain.value = 1
    source.connect(trim)
    trim.connect(chain.input)

    this.micStreams.set(trackId, stream)
    this.micNodes.set(trackId, source)
    this.emit('micChange', trackId, true)
  }

  stopMicrophone(trackId: TrackId): void {
    const stream = this.micStreams.get(trackId)
    if (!stream) return
    for (const track of stream.getTracks()) track.stop()
    this.micNodes.get(trackId)?.disconnect()
    this.micStreams.delete(trackId)
    this.micNodes.delete(trackId)
    this.emit('micChange', trackId, false)
  }

  isMicOpen(trackId: TrackId): boolean {
    return this.micStreams.has(trackId)
  }
  setTrackSequencer(trackId: TrackId, sequencer: TrackSequencer | null): void {
    const project = this.project
    if (!project) return
    this.project = {
      ...project,
      tracks: project.tracks.map((track) =>
        track.id === trackId ? { ...track, sequencer } : track,
      ),
    }
    if (this.playing) this.rewindScheduler()
  }

  syncProject(project: Project): void {
    this.project = project
    this.rebuildChains(project)
    this.syncMasterVolume(project)
  }

  // ---- automation -------------------------------------------------------

  setAutomationLane(trackId: TrackId, deviceId: string, paramId: string, points: AutomationPoint[]): void {
    const project = this.project
    if (!project) return
    const existing = project.automation.find(
      (l) => l.trackId === trackId && l.deviceId === deviceId && l.paramId === paramId,
    )
    if (existing) {
      existing.points = points
    } else {
      project.automation.push({ id: createId(), trackId, deviceId, paramId, points, curve: 'linear' })
    }
  }

  removeAutomationLane(laneId: AutomationLaneId): void {
    const project = this.project
    if (!project) return
    project.automation = project.automation.filter((l) => l.id !== laneId)
  }

  // ---- render -----------------------------------------------------------

  async renderToWav(): Promise<{ buffer: ArrayBuffer; sampleRate: number } | null> {
    const project = this.project
    if (!project) return null
    const sampleRate = this.ctx?.sampleRate ?? 44100
    const endBeat = project.renderSettings.endBeat ?? this.arrangementEndBeat(project)
    const durationSec = (endBeat * 60) / project.bpm
    const offlineCtx = new OfflineAudioContext(2, Math.ceil(sampleRate * durationSec), sampleRate)

    const masterGain = offlineCtx.createGain()
    masterGain.gain.value = project.masterVolume
    masterGain.connect(offlineCtx.destination)

    for (const entry of project.arrangement) {
      const track = project.tracks.find((t) => t.id === entry.trackId)
      const clip = project.slots[track?.id ?? '']?.find((c) => c?.id === entry.clipId)
      if (!track || !clip || entry.muted) continue
      const input = offlineCtx.createGain()
      const gain = offlineCtx.createGain()
      const panner = offlineCtx.createStereoPanner()
      panner.pan.value = track.mixer.pan
      input.connect(gain)
      gain.connect(panner)
      panner.connect(offlineCtx.destination)
      gain.gain.setValueAtTime(track.mixer.volume, 0)

      const startSec = (entry.startBeat * 60) / project.bpm
      const lenSec = (entry.lengthBeats * 60) / project.bpm

      if (clip.content.kind === 'audio') {
        const asset = project.assets[clip.content.assetId]
        if (asset?.buffer) {
          const bs = offlineCtx.createBufferSource()
          bs.buffer = asset.buffer
          bs.playbackRate.setValueAtTime(1, 0)
          bs.connect(input)
          bs.start(startSec)
          bs.stop(startSec + lenSec + 0.5)
        }
      } else {
        const osc = offlineCtx.createOscillator()
        osc.type = 'sawtooth'
        osc.frequency.setValueAtTime(440, 0)
        osc.connect(input)
        osc.start(startSec)
        osc.stop(startSec + lenSec + 0.5)
      }
    }

    try {
      const rendered = await offlineCtx.startRendering()
      return { buffer: this.encodeWav(rendered), sampleRate }
    } catch {
      return null
    }
  }

  private arrangementEndBeat(project: Project): number {
    let max = 0
    for (const entry of project.arrangement) {
      max = Math.max(max, entry.startBeat + entry.lengthBeats)
    }
    return max > 0 ? max : project.scenes.length * project.timeSignature[0]
  }

  private encodeWav(buffer: AudioBuffer): ArrayBuffer {
    const numChannels = buffer.numberOfChannels
    const sampleRate = buffer.sampleRate
    const bitDepth = 16
    const byteRate = sampleRate * numChannels * (bitDepth / 8)
    const blockAlign = numChannels * (bitDepth / 8)
    const dataSize = buffer.length * numChannels * 2
    const totalSize = 44 + dataSize

    const arrayBuffer = new ArrayBuffer(totalSize)
    const view = new DataView(arrayBuffer)

    const writeString = (offset: number, str: string) => {
      for (let i = 0; i < str.length; i++) view.setUint8(offset + i, str.charCodeAt(i))
    }

    writeString(0, 'RIFF')
    view.setUint32(4, totalSize - 8, true)
    writeString(8, 'WAVE')
    writeString(12, 'fmt ')
    view.setUint32(16, 16, true)
    view.setUint16(20, 1, true)
    view.setUint16(22, numChannels, true)
    view.setUint32(24, sampleRate, true)
    view.setUint32(28, byteRate, true)
    view.setUint16(32, blockAlign, true)
    view.setUint16(34, bitDepth, true)
    writeString(36, 'data')
    view.setUint32(40, dataSize, true)

    let offset = 44
    for (let i = 0; i < buffer.length; i++) {
      for (let ch = 0; ch < numChannels; ch++) {
        const data = buffer.getChannelData(ch)
        let sample = Math.max(-1, Math.min(1, data[i] ?? 0))
        sample = sample < 0 ? sample * 0x8000 : sample * 0x7fff
        view.setInt16(offset, sample, true)
        offset += 2
      }
    }
    return arrayBuffer
  }
  // ---- recording -------------------------------------------------------

  async startRecording(): Promise<void> {
    if (this.recording) return
    const ctx = this.ctx
    if (!ctx) throw new Error('El motor de audio no est\u00e1 iniciado.')
    await this.ensureRecorder()
    this.stopRecordingResolve = null
    this.recorderNode?.port.postMessage({ type: 'start' })
    this.recording = true
    this.recordStartCtxTime = ctx.currentTime
    this.emit('recordingChange', true)
  }

  async stopRecording(): Promise<AudioAsset | null> {
    if (!this.recording) return null
    const ctx = this.ctx
    if (!ctx) return null

    this.recording = false
    this.emit('recordingChange', false)

    const buffer = await new Promise<AudioBuffer | null>((resolve) => {
      this.stopRecordingResolve = resolve
      this.recorderNode?.port.postMessage({ type: 'stop' })
      window.setTimeout(() => {
        if (this.stopRecordingResolve === resolve) {
          this.stopRecordingResolve = null
          resolve(null)
        }
      }, 3000)
    })

    if (!buffer || buffer.length === 0) return null

    return {
      id: createId(),
      name: `Loop ${new Date().toLocaleTimeString('es-ES')}`,
      durationSeconds: buffer.duration,
      sampleRate: buffer.sampleRate,
      channels: buffer.numberOfChannels,
      peaks: computePeaks(buffer),
      buffer,
    }
  }

  isRecording(): boolean {
    return this.recording
  }

  getRecordedSeconds(): number {
    const ctx = this.ctx
    if (!ctx || !this.recording) return 0
    return ctx.currentTime - this.recordStartCtxTime
  }

  private async ensureRecorder(): Promise<void> {
    const ctx = this.ctx
    if (!ctx) throw new Error('El motor de audio no est\u00e1 iniciado.')
    if (this.recorderNode) return
    if (typeof ctx.audioWorklet === 'undefined') {
      throw new Error('Este navegador no soporta AudioWorklet.')
    }
    await ctx.audioWorklet.addModule(RECORDER_WORKLET_URL)
    this.recorderNode = new AudioWorkletNode(ctx, 'ddd-recorder', {
      numberOfInputs: 1, numberOfOutputs: 0, channelCount: 2,
    })
    this.recorderNode.port.onmessage = (event: MessageEvent) => {
      const data = event.data as { type: 'stereo'; left: ArrayBuffer; right: ArrayBuffer; sampleRate: number } | undefined
      if (data?.type !== 'stereo' || !this.ctx) return
      const left = new Float32Array(data.left)
      const right = new Float32Array(data.right)
      const buffer = this.ctx.createBuffer(2, left.length, data.sampleRate)
      buffer.copyToChannel(left, 0)
      buffer.copyToChannel(right, 1)
      const resolve = this.stopRecordingResolve
      this.stopRecordingResolve = null
      resolve?.(buffer)
    }
    this.masterGain?.connect(this.recorderNode)
  }
  // ---- events ----------------------------------------------------------

  on<K extends keyof EngineEvents>(event: K, handler: EngineEvents[K]): () => void {
    let set = this.handlers.get(event) as Set<EngineEvents[K]> | undefined
    if (!set) {
      set = new Set<EngineEvents[K]>()
      this.handlers.set(event, set as unknown as Set<(...args: never[]) => void>)
    }
    set.add(handler)
    return () => { set.delete(handler) }
  }

  private emit<K extends keyof EngineEvents>(event: K, ...args: Parameters<EngineEvents[K]>): void {
    const set = this.handlers.get(event) as Set<EngineEvents[K]> | undefined
    if (!set) return
    for (const handler of set) {
      try {
        ;(handler as unknown as (...args: unknown[]) => void)(...args)
      } catch (err) {
        console.error(`[DDD] engine event handler for "${String(event)}" threw`, err)
      }
    }
  }

  private emitTransport(): void {
    this.emit('transportChange', this.getTransportSnapshot())
  }

  // ---- graph -----------------------------------------------------------

  private rebuildChains(project: Project): void {
    const ctx = this.ctx
    if (!ctx) return

    for (const chain of this.chains.values()) {
      for (const effect of chain.effects) effect.dispose()
      chain.input.disconnect()
      chain.gain.disconnect()
      chain.panner.disconnect()
      chain.analyser.disconnect()
    }
    for (const chain of this.returnChains.values()) {
      for (const effect of chain.effects) effect.dispose()
      chain.input.disconnect()
      chain.gain.disconnect()
      chain.panner.disconnect()
      chain.analyser.disconnect()
    }
    this.chains.clear()
    this.returnChains.clear()

    for (const track of project.tracks) this.attachTrack(track)
    for (const returnId of project.returnTracks) {
      const retTrack = project.tracks.find((t) => t.id === returnId)
      if (retTrack) this.attachReturnChain(returnId, retTrack)
    }
    this.syncMasterVolume(project)
  }

  private attachTrack(track: Track): void {
    const ctx = this.ctx
    const project = this.project
    if (!ctx || !project || this.chains.has(track.id)) return

    const input = ctx.createGain()
    const gain = ctx.createGain()
    const panner = ctx.createStereoPanner()
    const analyser = ctx.createAnalyser()
    analyser.fftSize = 2048
    panner.pan.value = track.mixer.pan

    gain.connect(panner)
    panner.connect(analyser)
    if (this.masterGain) analyser.connect(this.masterGain)

    const chain: TrackChain = {
      input, effects: [], gain, panner, analyser,
      smoothedPeak: 0, smoothedRms: 0, storedVolume: track.mixer.volume,
      sendGains: new Map(),
    }

    for (const instance of track.devices ?? []) {
      const built = this.buildEffectNode(instance)
      if (built) chain.effects.push(built)
    }
    this.relinkChain(chain)

    this.chains.set(track.id, chain)
    this.applyGain(chain, isTrackAudible(project, track))
  }

  private attachReturnChain(returnId: string, track: Track): void {
    const ctx = this.ctx
    if (!ctx || this.returnChains.has(returnId)) return

    const input = ctx.createGain()
    const gain = ctx.createGain()
    const panner = ctx.createStereoPanner()
    const analyser = ctx.createAnalyser()
    analyser.fftSize = 2048
    panner.pan.value = track.mixer.pan

    gain.connect(panner)
    panner.connect(analyser)
    if (this.masterGain) analyser.connect(this.masterGain)

    const chain: TrackChain = {
      input, effects: [], gain, panner, analyser,
      smoothedPeak: 0, smoothedRms: 0, storedVolume: track.mixer.volume,
      sendGains: new Map(),
    }

    for (const instance of track.devices ?? []) {
      const built = this.buildEffectNode(instance)
      if (built) chain.effects.push(built)
    }
    this.relinkChain(chain)
    this.returnChains.set(returnId, chain)
    this.applyGain(chain, true)
  }

  private relinkChain(chain: TrackChain): void {
    chain.input.disconnect()
    let cursor: AudioNode = chain.input
    for (const effect of chain.effects) {
      effect.bypass.disconnect()
      cursor.connect(effect.bypass)
      cursor = effect.bypass
    }
    cursor.connect(chain.gain)
  }

  private applyGain(chain: TrackChain, audible?: boolean): void {
    const ctx = this.ctx
    if (!ctx) return
    const raw = chain.storedVolume
    const target = !Number.isFinite(raw) ? 0 : audible === false ? 0 : Math.min(2, Math.max(0, raw))
    chain.gain.gain.setTargetAtTime(target, ctx.currentTime, 0.01)
  }
  // ---- clock -----------------------------------------------------------

  private currentBeat(): number {
    const ctx = this.ctx
    const bpm = this.project?.bpm ?? 120
    if (!ctx) return this.startBeat
    return contextTimeToBeat(ctx.currentTime, this.startBeat, this.startCtxTime, bpm)
  }

  private beatToTime(beat: number): number {
    const bpm = this.project?.bpm ?? 120
    return beatToContextTime(beat, this.startBeat, this.startCtxTime, bpm)
  }

  private gridBeats(): number {
    return Math.max(0.0625, this.project?.scale.gridBeats ?? 0.25)
  }

  private loopOrigin(): number {
    const beatsPerBar = this.project?.timeSignature[0] ?? 4
    return Math.floor(this.startBeat / beatsPerBar) * beatsPerBar
  }

  private stopAllClips(): void {
    for (const entry of this.activeClips.values()) {
      for (const voice of entry.voices) voice.stop()
    }
    this.activeClips.clear()
  }

  // ---- per-frame work --------------------------------------------------

  private startTickLoop(): void {
    const tick = (): void => {
      this.rafId = requestAnimationFrame(tick)
      this.frame += 1
      this.flushClipStates()
      this.scheduleAhead()
      if (this.playing) this.paintSequencer()
      if (this.frame % 2 === 0) {
        this.publishMeters()
        if (this.playing) this.emitTransport()
      }
    }
    this.rafId = requestAnimationFrame(tick)
    this.schedulerId = window.setInterval(() => this.scheduleAhead(), SCHEDULER_INTERVAL_MS)
  }

  private scheduleAhead(): void {
    if (!this.playing) return
    this.scheduleSequencers()
    this.scheduleMetronome()
    this.scheduleLoops()
    this.scheduleArrangement()
    this.pruneScheduledNotes()
  }

  private sessionOwns(trackId: TrackId): boolean {
    for (const entry of this.activeClips.values()) {
      if (entry.trackId === trackId) return true
    }
    return false
  }

  private scheduleArrangement(): void {
    const ctx = this.ctx
    const project = this.project
    if (!ctx || !project) return
    const now = ctx.currentTime
    const beatNow = this.currentBeat()
    const beatHorizon = contextTimeToBeat(
      now + LOOKAHEAD_SEC, this.startBeat, this.startCtxTime, project.bpm,
    )

    this.arrangementVoices = this.arrangementVoices.filter((item) => item.voice.endTime >= now)

    for (const entry of project.arrangement) {
      if (this.arrangementFired.has(entry.id)) continue
      if (this.sessionOwns(entry.trackId)) continue
      const window = arrangementWindow(entry.startBeat, entry.lengthBeats, beatNow, beatHorizon)
      if (window === 'pending') continue
      if (window === 'done') {
        this.arrangementFired.add(entry.id)
        continue
      }
      const clip = this.clipById(entry.clipId)
      if (!clip) {
        this.arrangementFired.add(entry.id)
        continue
      }
      const remain = entry.startBeat + entry.lengthBeats - window.fromBeat
      let when = this.beatToTime(window.fromBeat)
      const resumeAt = this.arrangementResumeAt.get(entry.trackId) ?? 0
      if (when < resumeAt) when = resumeAt
      if (when > now + LOOKAHEAD_SEC) continue
      const placed: Clip = { ...clip, lengthBeats: Math.max(0.01, remain), gain: entry.gain }
      const voice = this.spawnVoice(entry.trackId, placed, 1, 1, Math.max(when, now))
      this.arrangementFired.add(entry.id)
      if (voice !== NO_VOICE) this.arrangementVoices.push({ trackId: entry.trackId, voice })
    }
  }

  private clipById(clipId: string): Clip | null {
    const project = this.project
    if (!project) return null
    for (const track of project.tracks) {
      for (const clip of project.slots[track.id] ?? []) {
        if (clip?.id === clipId) return clip
      }
    }
    return null
  }

  private releaseArrangement(trackId: TrackId, when: number): void {
    const keep: { trackId: TrackId; voice: VoiceHandle }[] = []
    for (const item of this.arrangementVoices) {
      if (item.trackId === trackId) item.voice.stopAt(when)
      else keep.push(item)
    }
    this.arrangementVoices = keep
    this.arrangementResumeAt.set(trackId, when)
    const project = this.project
    if (!project) return
    for (const entry of project.arrangement) {
      if (entry.trackId === trackId) this.arrangementFired.delete(entry.id)
    }
  }

  private stopArrangement(): void {
    for (const item of this.arrangementVoices) item.voice.stop()
    this.arrangementVoices = []
    this.arrangementFired.clear()
    this.arrangementResumeAt.clear()
  }
  private scheduleSequencers(): void {
    const ctx = this.ctx
    const project = this.project
    if (!ctx || !project || this.nextStepRaw === null) return

    const grid = this.gridBeats()
    const now = ctx.currentTime
    const planned = planSteps(
      this.nextStepRaw, grid, now, now + LOOKAHEAD_SEC,
      this.startBeat, this.startCtxTime, project.bpm,
    )
    this.nextStepRaw = planned.nextRaw

    for (const step of planned.steps) {
      if (step.when === null) continue
      this.fireStep(step.raw, grid, step.when)
    }
  }

  private fireStep(raw: number, grid: number, when: number): void {
    const project = this.project
    if (!project) return
    for (const track of project.tracks) {
      const seq = track.sequencer
      if (!seq?.enabled || seq.steps.length === 0) continue
      const hit =
        seq.arp.mode === 'off'
          ? stepHit(seq.steps, seq.mode, raw)
          : resolveArp(seq.steps, seq.mode, seq.arp.mode, seq.arp.rate, raw)
      if (!hit) continue
      this.fireSequencerNote(
        track.id, track.color, seq, hit.semitone, hit.velocity, hit.stepIndex, grid, when,
      )
    }
  }

  private fireSequencerNote(trackId: TrackId, color: string, seq: TrackSequencer, semitones: number, velocity: number, stepIndex: number, grid: number, when: number): void {
    const clip: Clip = {
      id: `seq-${trackId}-${stepIndex}`,
      name: seq.source === 'osc' ? 'Osciladores' : (VOICE_LABELS[seq.voice] ?? seq.voice),
      color,
      lengthBeats: grid,
      content: seq.source === 'osc' ? { kind: 'osc', patch: seq.osc } : { kind: 'synth', voice: seq.voice },
      fadeInSec: 0, fadeOutSec: 0, gain: 1, warpMarkers: [], reverse: false,
    }
    const ratio = Math.pow(2, semitones / 12)
    const amp = Math.min(1, Math.max(0.05, velocity))
    const voice = this.spawnVoice(trackId, clip, ratio, amp, when)
    if (voice === NO_VOICE) return
    this.scheduledNotes.push(voice)
  }

  private paintSequencer(): void {
    const project = this.project
    if (!project) return
    const grid = this.gridBeats()
    const raw = Math.floor(this.currentBeat() / grid)
    if (raw === this.paintedRaw) return
    this.paintedRaw = raw

    for (const track of project.tracks) {
      const seq = track.sequencer
      if (!seq?.enabled || seq.steps.length === 0) continue
      if (seq.arp.mode !== 'off') {
        const hit = resolveArp(seq.steps, seq.mode, seq.arp.mode, seq.arp.rate, raw)
        if (!hit) continue
        this.emit('sequencerStep', track.id, hit.stepIndex)
      } else {
        const hit = stepHit(seq.steps, seq.mode, raw)
        if (hit) this.emit('sequencerStep', track.id, hit.stepIndex)
      }
    }
  }

  private scheduleLoops(): void {
    // Session clips loop handled via activeClips nextLoopTime
  }

  private scheduleMetronome(): void {
    const ctx = this.ctx
    const project = this.project
    if (!ctx || !this.metronome || !project || this.nextMetronomeBeat === null) return

    const now = ctx.currentTime
    const beatsPerBar = project.timeSignature[0]
    const beat = this.nextMetronomeBeat
    const when = this.beatToTime(beat)

    if (when > now + LOOKAHEAD_SEC) return

    const click = ctx.createOscillator()
    const clickGain = ctx.createGain()
    click.type = 'sine'
    click.frequency.setValueAtTime(beat % beatsPerBar === 1 ? 1000 : 800, now)
    clickGain.gain.setValueAtTime(0.15, now)
    clickGain.gain.exponentialRampToValueAtTime(0.001, now + 0.05)
    click.connect(clickGain)
    clickGain.connect(this.masterGain ?? ctx.destination)
    click.start(now)
    click.stop(now + 0.1)

    this.nextMetronomeBeat += 1
    this.scheduleAhead()
  }

  private pruneScheduledNotes(): void {
    const now = this.ctx?.currentTime ?? 0
    this.scheduledNotes = this.scheduledNotes.filter((v) => v.endTime > now)
  }

  private cancelFutureSequencerNotes(): void {
    for (const voice of this.scheduledNotes) voice.stop()
    this.scheduledNotes = []
  }

  private stopScheduledNotes(): void {
    this.cancelFutureSequencerNotes()
  }

  private rewindScheduler(): void {
    if (this.playing && this.ctx) {
      this.nextStepRaw = initialStepIndex(this.currentBeat(), this.gridBeats())
    }
  }
  private flushClipStates(): void {
    if (this.queuedClipStates.length === 0) return
    const now = this.ctx?.currentTime ?? 0
    const pending: typeof this.queuedClipStates = []
    for (const item of this.queuedClipStates) {
      if (item.at <= now + 0.02) this.emit('clipStateChange', item.trackId, item.slotIndex, item.state)
      else pending.push(item)
    }
    this.queuedClipStates = pending
  }

  private queueClipState(trackId: TrackId, slotIndex: number, state: 'stopped' | 'triggered' | 'playing', at: number): void {
    const now = this.ctx?.currentTime ?? 0
    if (at <= now + 0.02) {
      this.emit('clipStateChange', trackId, slotIndex, state)
      return
    }
    this.queuedClipStates.push({ trackId, slotIndex, state, at })
  }

  private dropQueuedClip(trackId: TrackId, slotIndex: number): void {
    this.queuedClipStates = this.queuedClipStates.filter(
      (item) => item.trackId !== trackId || item.slotIndex !== slotIndex,
    )
  }

  private nextLaunchTime(): number {
    const ctx = this.ctx
    const project = this.project
    if (!ctx || !project) return 0
    return nextGridTime(ctx.currentTime, this.startBeat, this.startCtxTime, project.bpm, this.gridBeats())
  }

  private stopTrackClips(trackId: TrackId, when: number): void {
    this.releaseArrangement(trackId, when)
    const row = this.project?.slots[trackId] ?? []
    row.forEach((clip, index) => {
      if (!clip || !this.activeClips.has(`${trackId}:${index}`)) return
      this.releaseClipAt(trackId, index, when)
      this.dropQueuedClip(trackId, index)
      this.queueClipState(trackId, index, 'stopped', when)
    })
  }

  private releaseClipAt(trackId: TrackId, slotIndex: number, when: number): void {
    const key = `${trackId}:${slotIndex}`
    const entry = this.activeClips.get(key)
    if (!entry) return
    this.activeClips.delete(key)
    for (const voice of entry.voices) voice.stopAt(when)
  }

  // ---- insert effects ---------------------------------------------------

  addEffect(trackId: TrackId, type: EffectId): EffectInstance {
    const instance = createEffectInstance(type)
    const chain = this.chains.get(trackId)
    if (chain) {
      const built = this.buildEffectNode(instance)
      if (built) {
        chain.effects.push(built)
        this.relinkChain(chain)
      }
    }
    this.emit('trackChange', trackId)
    return instance
  }

  removeEffect(trackId: TrackId, effectId: string): void {
    const chain = this.chains.get(trackId)
    if (!chain) return
    const index = chain.effects.findIndex((e) => e.id === effectId)
    if (index < 0) return
    const [removed] = chain.effects.splice(index, 1)
    removed?.dispose()
    this.relinkChain(chain)
    this.emit('trackChange', trackId)
  }

  setEffectParam(trackId: TrackId, effectId: string, paramId: string, value: number): void {
    const chain = this.chains.get(trackId)
    const entry = chain?.effects.find((e) => e.id === effectId)
    entry?.setParam(paramId, value)
  }

  setEffectEnabled(trackId: TrackId, effectId: string, enabled: boolean): void {
    const chain = this.chains.get(trackId)
    const entry = chain?.effects.find((e) => e.id === effectId)
    if (!chain || !entry) return
    entry.bypass.gain.value = enabled ? 1 : 0
    this.emit('trackChange', trackId)
  }

  moveEffect(trackId: TrackId, effectId: string, delta: number): void {
    const chain = this.chains.get(trackId)
    if (!chain) return
    const index = chain.effects.findIndex((e) => e.id === effectId)
    if (index < 0) return
    const target = Math.min(chain.effects.length - 1, Math.max(0, index + delta))
    if (target === index) return
    const [entry] = chain.effects.splice(index, 1)
    if (!entry) return
    chain.effects.splice(target, 0, entry)
    this.relinkChain(chain)
    this.emit('trackChange', trackId)
  }

  private buildEffectNode(instance: EffectInstance): BuiltEffect | null {
    const ctx = this.ctx
    if (!ctx) return null
    const nodes = createEffectNodes(ctx, instance)
    const bypass = ctx.createGain()
    bypass.gain.value = instance.enabled ? 1 : 0
    nodes.output.connect(bypass)
    return {
      id: instance.id,
      type: instance.type,
      bypass,
      setParam: (paramId: string, value: number) => nodes.setParam(paramId, value),
      dispose: () => { nodes.dispose(); bypass.disconnect() },
    }
  }
  // ---- voice synthesis --------------------------------------------------

  private createVoice(ctx: AudioContext, clip: Clip, pitchRatio: number, velocity: number): Voice {
    const sources: AudioScheduledSourceNode[] = []
    const gain = ctx.createGain()
    gain.gain.setValueAtTime(Math.min(1, Math.max(0.05, velocity)) * (clip.gain ?? 1), 0)

    if (clip.content.kind === 'osc') {
      const osc = ctx.createOscillator()
      osc.type = 'sawtooth'
      osc.frequency.setValueAtTime(440 * pitchRatio, 0)
      osc.connect(gain)
      sources.push(osc)
      return { sources, source: osc, output: gain, schedule: () => {}, release: 0.1 }
    }

    if (clip.content.kind === 'audio') {
      const project = this.project
      const asset = project?.assets[clip.content.assetId]
      if (!asset || !asset.buffer) {
        const osc = ctx.createOscillator()
        osc.type = 'sine'
        osc.frequency.setValueAtTime(440, 0)
        osc.connect(gain)
        sources.push(osc)
        return { sources, source: osc, output: gain, schedule: () => {}, release: 0.1 }
      }
      const bufferSource = ctx.createBufferSource()
      bufferSource.buffer = asset.buffer
      bufferSource.playbackRate.setValueAtTime(pitchRatio, 0)
      bufferSource.connect(gain)
      sources.push(bufferSource)
      return { sources, source: bufferSource, output: gain, schedule: () => {}, release: 0.1 }
    }

    const synthContent = clip.content as { voice: SynthVoice }
    const spec = VOICES[synthContent.voice]
    const osc = ctx.createOscillator()
    osc.type = spec.waveform ?? 'sine'
    osc.frequency.setValueAtTime(spec.frequency ?? 440, 0)
    if (spec.detune) osc.detune.setValueAtTime(spec.detune, 0)

    if (spec.pitchEnvelope) {
      osc.frequency.setValueAtTime(spec.pitchEnvelope.from, 0)
      osc.frequency.exponentialRampToValueAtTime(Math.max(1, spec.pitchEnvelope.to), spec.pitchEnvelope.time)
    }

    if (spec.filterHz) {
      const filter = ctx.createBiquadFilter()
      filter.type = spec.filterType ?? 'lowpass'
      filter.frequency.setValueAtTime(spec.filterHz, 0)
      if (spec.filterQ) filter.Q.setValueAtTime(spec.filterQ, 0)
      osc.connect(filter)
      filter.connect(gain)
    } else {
      osc.connect(gain)
    }

    if (spec.noiseMix && spec.noiseMix > 0) {
      const noise = ctx.createBufferSource()
      const noiseBuffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate)
      const data = noiseBuffer.getChannelData(0)
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
      noise.buffer = noiseBuffer
      noise.loop = true

      const noiseGain = ctx.createGain()
      noiseGain.gain.setValueAtTime(spec.noiseMix, 0)

      const noiseFilter = ctx.createBiquadFilter()
      noiseFilter.type = spec.filterType ?? 'highpass'
      noiseFilter.frequency.setValueAtTime(spec.filterHz ?? 1000, 0)

      noise.connect(noiseGain)
      if (spec.noiseMixBeforeFilter) {
        noiseGain.connect(noiseFilter)
        noiseFilter.connect(gain)
      } else {
        noiseGain.connect(gain)
      }
      sources.push(noise)
      noise.start(0)
    }

    sources.push(osc)
    return { sources, source: osc, output: gain, schedule: () => {}, release: spec.release }
  }

  // ---- meters -----------------------------------------------------------

  private publishMeters(): void {
    const ctx = this.ctx
    if (!ctx || !this.masterAnalyser) return

    this.masterAnalyser.getFloatFrequencyData(this.meterBuf as any)
    let peak = 0
    let rms = 0
    for (let i = 0; i < this.meterBuf.length; i++) {
      const v = Math.abs(this.meterBuf[i] ?? 0)
      if (v > peak) peak = v
      rms += v * v
    }
    rms = Math.sqrt(rms / this.meterBuf.length)
    this.masterSmoothedPeak = 0.9 * this.masterSmoothedPeak + 0.1 * peak
    this.masterSmoothedRms = 0.9 * this.masterSmoothedRms + 0.1 * rms
    this.emit('masterMeter', { peak: this.masterSmoothedPeak, rms: this.masterSmoothedRms })

    for (const [trackId, chain] of this.chains) {
      chain.analyser.getFloatFrequencyData(this.meterBuf as any)
      let tPeak = 0
      let tRms = 0
      for (let i = 0; i < this.meterBuf.length; i++) {
        const v = Math.abs(this.meterBuf[i] ?? 0)
        if (v > tPeak) tPeak = v
        tRms += v * v
      }
      tRms = Math.sqrt(tRms / this.meterBuf.length)
      chain.smoothedPeak = 0.9 * chain.smoothedPeak + 0.1 * tPeak
      chain.smoothedRms = 0.9 * chain.smoothedRms + 0.1 * tRms
      this.emit('meterUpdate', trackId, { peak: chain.smoothedPeak, rms: chain.smoothedRms })
    }
  }

  private syncMasterVolume(project: Project): void {
    const ctx = this.ctx
    if (!ctx || !this.masterGain) return
    const value = Number.isFinite(project.masterVolume)
      ? Math.min(2, Math.max(0, project.masterVolume))
      : DEFAULT_MASTER_VOLUME
    this.masterGain.gain.setTargetAtTime(value, ctx.currentTime, 0.01)
  }
}
