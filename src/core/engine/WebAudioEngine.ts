/**
 * DooDooDaw - Phase 1 engine.
 *
 * Prototype audio engine built on the Web Audio API. It exists so the UI can be
 * developed and validated before the native engine exists.
 *
 * IMPORTANT: this is NOT production audio. Output latency still depends on the
 * browser, and a hidden tab can stall the scheduler. See AD-004 and AD-009.
 *
 * Notes are not fired from the animation frame. The frame only paints. Audio
 * is scheduled a short time ahead on AudioContext.currentTime (scheduler.ts).
 *
 * Replacing this file with a Rust implementation must not require any change
 * under src/ui/.
 */

import type {
  AssetId,
  AudioAsset,
  Clip,
  EffectId,
  EffectInstance,
  OscPatch,
  Project,
  SynthVoice,
  Track,
  TrackId,
  TrackSequencer,
} from '../types'
import { computePeaks } from '../audio/assets'
import { createEffectInstance, createEffectNodes } from '../audio/effects'
import { sanitizeOscPatch, scaleRootHz } from '../audio/oscillator'
import { audioBufferToWav } from '../audio/wav'
import { DEFAULT_MASTER_VOLUME, VOICE_LABELS, createId, getSlot, isTrackAudible } from '../types'
import type {
  ClipPlaybackState,
  DddEngine,
  EngineEvents,
  TrackMeter,
  TrackParam,
  TransportSnapshot,
  TriggerHandle,
} from './Engine'
import {
  COMMIT_SEC,
  LATE_WINDOW_SEC,
  LOOKAHEAD_SEC,
  SCHEDULER_INTERVAL_MS,
  beatToContextTime,
  clipLengthSeconds,
  contextTimeToBeat,
  arrangementWindow,
  initialStepIndex,
  nextGridTime,
  planLoopStarts,
  planSteps,
  resolveArp,
  stepHit,
  stepIndexFor,
} from './scheduler'

type AnyHandler = (...args: never[]) => void

const SECONDS_PER_MINUTE = 60

/** Served from /public, so the worklet is not bundled. */
const RECORDER_WORKLET_URL = '/ddd-recorder.worklet.js'

/** Minimum gain used for exponential ramps, which cannot touch zero. */
const RAMP_FLOOR = 0.0001

// ---- voice table --------------------------------------------------------

interface VoiceSpec {
  /** Timbre of the tonal part. Ignored when the voice is pure noise. */
  waveform?: OscillatorType
  /** Only meaningful when the voice has a tonal part. */
  frequency?: number
  detune?: number
  /** Frequency sweep, used for percussive bass and tom sounds. */
  pitchEnvelope?: { from: number; to: number; time: number }
  filterHz?: number
  filterType?: BiquadFilterType
  filterQ?: number
  /** Pure noise source, no oscillator. */
  noise?: boolean
  /**
   * 0..1 blend of white noise with the tone. Real drums and reed instruments
   * are a mix of both, which is why this exists rather than a boolean.
   */
  noiseMix?: number
  /** When true the noise joins before the filter instead of after it. */
  noiseMixBeforeFilter?: boolean
  attack: number
  decay: number
  sustain: number
  release: number
}

/**
 * The built-in content library.
 *
 * Everything is synthesised at runtime: no sample files ship with DDD, so
 * there is no sample-library licensing to inherit. The values here are tuned by
 * ear, not derived from any commercial product.
 */
const VOICES: Record<SynthVoice, VoiceSpec> = {
  // ---- percussion -------------------------------------------------------
  kick: {
    waveform: 'sine',
    frequency: 60,
    pitchEnvelope: { from: 150, to: 45, time: 0.09 },
    attack: 0.002,
    decay: 0.34,
    sustain: 0,
    release: 0.06,
  },
  snare: {
    waveform: 'triangle',
    frequency: 190,
    noiseMix: 0.7,
    noiseMixBeforeFilter: true,
    filterHz: 1400,
    filterType: 'highpass',
    attack: 0.001,
    decay: 0.18,
    sustain: 0,
    release: 0.06,
  },
  clap: {
    noise: true,
    filterHz: 1500,
    filterType: 'bandpass',
    filterQ: 1.4,
    attack: 0.004,
    decay: 0.22,
    sustain: 0,
    release: 0.08,
  },
  hat: {
    noise: true,
    filterHz: 8000,
    filterType: 'highpass',
    attack: 0.001,
    decay: 0.05,
    sustain: 0,
    release: 0.02,
  },
  openHat: {
    noise: true,
    filterHz: 7000,
    filterType: 'highpass',
    attack: 0.001,
    decay: 0.38,
    sustain: 0,
    release: 0.1,
  },
  rim: {
    waveform: 'triangle',
    frequency: 450,
    noiseMix: 0.45,
    noiseMixBeforeFilter: true,
    filterHz: 2200,
    filterType: 'bandpass',
    filterQ: 3,
    attack: 0.001,
    decay: 0.045,
    sustain: 0,
    release: 0.02,
  },
  tomLow: {
    waveform: 'sine',
    frequency: 110,
    pitchEnvelope: { from: 160, to: 70, time: 0.12 },
    attack: 0.002,
    decay: 0.32,
    sustain: 0,
    release: 0.06,
  },
  tomMid: {
    waveform: 'sine',
    frequency: 170,
    pitchEnvelope: { from: 240, to: 100, time: 0.1 },
    attack: 0.002,
    decay: 0.26,
    sustain: 0,
    release: 0.05,
  },
  tomHigh: {
    waveform: 'sine',
    frequency: 250,
    pitchEnvelope: { from: 340, to: 150, time: 0.08 },
    attack: 0.002,
    decay: 0.2,
    sustain: 0,
    release: 0.04,
  },
  crash: {
    noise: true,
    filterHz: 5000,
    filterType: 'highpass',
    attack: 0.002,
    decay: 1.3,
    sustain: 0.12,
    release: 0.5,
  },
  ride: {
    waveform: 'square',
    frequency: 820,
    noiseMix: 0.5,
    noiseMixBeforeFilter: true,
    filterHz: 6000,
    filterType: 'highpass',
    attack: 0.001,
    decay: 0.9,
    sustain: 0.1,
    release: 0.3,
  },
  shaker: {
    noise: true,
    filterHz: 9000,
    filterType: 'highpass',
    attack: 0.008,
    decay: 0.09,
    sustain: 0,
    release: 0.03,
  },
  cowbell: {
    waveform: 'square',
    frequency: 555,
    detune: 1200,
    filterHz: 2200,
    filterType: 'bandpass',
    filterQ: 2,
    attack: 0.002,
    decay: 0.24,
    sustain: 0,
    release: 0.05,
  },
  congaLow: {
    waveform: 'sine',
    frequency: 190,
    pitchEnvelope: { from: 260, to: 160, time: 0.08 },
    attack: 0.002,
    decay: 0.28,
    sustain: 0,
    release: 0.06,
  },
  congaHigh: {
    waveform: 'sine',
    frequency: 420,
    pitchEnvelope: { from: 560, to: 380, time: 0.05 },
    noiseMix: 0.22,
    noiseMixBeforeFilter: true,
    filterHz: 2600,
    filterType: 'highpass',
    attack: 0.001,
    decay: 0.16,
    sustain: 0,
    release: 0.04,
  },
  bongo: {
    waveform: 'sine',
    frequency: 360,
    pitchEnvelope: { from: 480, to: 300, time: 0.05 },
    attack: 0.002,
    decay: 0.18,
    sustain: 0,
    release: 0.05,
  },
  clave: {
    waveform: 'square',
    frequency: 1250,
    attack: 0.001,
    decay: 0.07,
    sustain: 0,
    release: 0.02,
  },
  timbale: {
    waveform: 'triangle',
    frequency: 520,
    pitchEnvelope: { from: 700, to: 440, time: 0.04 },
    noiseMix: 0.35,
    noiseMixBeforeFilter: true,
    filterHz: 3200,
    filterType: 'highpass',
    attack: 0.001,
    decay: 0.2,
    sustain: 0,
    release: 0.06,
  },
  tambora: {
    waveform: 'sine',
    frequency: 95,
    pitchEnvelope: { from: 140, to: 60, time: 0.07 },
    attack: 0.002,
    decay: 0.22,
    sustain: 0,
    release: 0.05,
  },
  guiro: {
    noise: true,
    filterHz: 2800,
    filterType: 'bandpass',
    filterQ: 2,
    attack: 0.004,
    decay: 0.12,
    sustain: 0,
    release: 0.03,
  },
  brushSnare: {
    noise: true,
    filterHz: 3200,
    filterType: 'bandpass',
    filterQ: 1.2,
    attack: 0.003,
    decay: 0.12,
    sustain: 0,
    release: 0.04,
  },

  // ---- bass -------------------------------------------------------------
  sub: {
    waveform: 'sine',
    frequency: 42,
    filterHz: 220,
    filterType: 'lowpass',
    attack: 0.012,
    decay: 0.4,
    sustain: 0.7,
    release: 0.15,
  },
  bass: {
    waveform: 'sawtooth',
    frequency: 55,
    filterHz: 420,
    filterType: 'lowpass',
    filterQ: 6,
    attack: 0.01,
    decay: 0.3,
    sustain: 0.55,
    release: 0.12,
  },
  reese: {
    waveform: 'sawtooth',
    frequency: 48,
    detune: 26,
    filterHz: 760,
    filterType: 'lowpass',
    filterQ: 3,
    attack: 0.02,
    decay: 0.4,
    sustain: 0.6,
    release: 0.2,
  },
  acid: {
    waveform: 'sawtooth',
    frequency: 55,
    filterHz: 900,
    filterType: 'lowpass',
    filterQ: 9,
    attack: 0.004,
    decay: 0.22,
    sustain: 0.35,
    release: 0.08,
  },

  // ---- keys -------------------------------------------------------------
  piano: {
    waveform: 'triangle',
    frequency: 220,
    noiseMix: 0.06,
    filterHz: 4200,
    filterType: 'lowpass',
    attack: 0.003,
    decay: 0.85,
    sustain: 0.08,
    release: 0.3,
  },
  rhodes: {
    waveform: 'sine',
    frequency: 220,
    detune: 1200,
    filterHz: 3000,
    filterType: 'lowpass',
    attack: 0.004,
    decay: 0.7,
    sustain: 0.22,
    release: 0.35,
  },
  marimba: {
    waveform: 'sine',
    frequency: 440,
    detune: 2400,
    attack: 0.002,
    decay: 0.16,
    sustain: 0,
    release: 0.1,
  },
  vibraphone: {
    waveform: 'sine',
    frequency: 440,
    detune: 700,
    attack: 0.003,
    decay: 1,
    sustain: 0,
    release: 0.45,
  },
  organ: {
    waveform: 'square',
    frequency: 220,
    detune: 4,
    filterHz: 2400,
    filterType: 'lowpass',
    attack: 0.012,
    decay: 0.1,
    sustain: 0.85,
    release: 0.08,
  },

  // ---- pad / lead --------------------------------------------------------
  pad: {
    waveform: 'sawtooth',
    frequency: 220,
    detune: 9,
    filterHz: 1800,
    filterType: 'lowpass',
    attack: 0.3,
    decay: 0.5,
    sustain: 0.7,
    release: 0.7,
  },
  strings: {
    waveform: 'sawtooth',
    frequency: 165,
    detune: 13,
    filterHz: 2200,
    filterType: 'lowpass',
    attack: 0.2,
    decay: 0.4,
    sustain: 0.65,
    release: 0.5,
  },
  lead: {
    waveform: 'square',
    frequency: 330,
    filterHz: 2600,
    filterType: 'lowpass',
    attack: 0.02,
    decay: 0.25,
    sustain: 0.45,
    release: 0.2,
  },
  pluck: {
    waveform: 'triangle',
    frequency: 440,
    filterHz: 3200,
    filterType: 'lowpass',
    attack: 0.005,
    decay: 0.2,
    sustain: 0,
    release: 0.1,
  },
  brass: {
    waveform: 'sawtooth',
    frequency: 146,
    detune: 6,
    noiseMix: 0.08,
    noiseMixBeforeFilter: true,
    filterHz: 1500,
    filterType: 'lowpass',
    attack: 0.05,
    decay: 0.3,
    sustain: 0.6,
    release: 0.25,
  },
  flute: {
    waveform: 'sine',
    frequency: 523,
    noiseMix: 0.1,
    noiseMixBeforeFilter: true,
    filterHz: 3000,
    filterType: 'lowpass',
    attack: 0.07,
    decay: 0.2,
    sustain: 0.75,
    release: 0.15,
  },
  choir: {
    waveform: 'sawtooth',
    frequency: 261,
    detune: 8,
    filterHz: 1200,
    filterType: 'lowpass',
    attack: 0.25,
    decay: 0.4,
    sustain: 0.75,
    release: 0.55,
  },
  bells: {
    waveform: 'sine',
    frequency: 880,
    detune: 1500,
    attack: 0.002,
    decay: 1.2,
    sustain: 0,
    release: 0.5,
  },
  acidLead: {
    waveform: 'square',
    frequency: 220,
    filterHz: 1900,
    filterType: 'lowpass',
    filterQ: 7,
    attack: 0.004,
    decay: 0.18,
    sustain: 0.3,
    release: 0.06,
  },
  stab: {
    waveform: 'sawtooth',
    frequency: 196,
    filterHz: 2100,
    filterType: 'lowpass',
    filterQ: 3,
    attack: 0.003,
    decay: 0.2,
    sustain: 0.25,
    release: 0.12,
  },
}

// ---- internal structures ------------------------------------------------

interface BuiltEffect {
  id: string
  type: EffectId
  /** Gain node after the effect; 0 while bypassed. */
  bypass: GainNode
  setParam: (paramId: string, value: number) => void
  dispose: () => void
}

interface TrackChain {
  input: GainNode
  /** Insert effects between input and gain, in order. */
  effects: BuiltEffect[]
  gain: GainNode
  panner: StereoPannerNode
  analyser: AnalyserNode
  /** Decayed peak so meters fall off smoothly instead of snapping to zero. */
  smoothedPeak: number
  smoothedRms: number
  storedVolume: number
}

interface VoiceHandle {
  /** Cut the voice now. */
  stop: () => void
  /**
   * End the voice at an audio-host time. A voice that has not started yet
   * is cancelled. One that is already sounding plays until `at`.
   */
  stopAt: (at: number) => void
  /** AudioContext time at which this voice should loop again. */
  nextLoopTime: number
  /** AudioContext time this voice was scheduled to start. */
  startTime: number
  /** AudioContext time after which the voice has finished, including release. */
  endTime: number
}

const NO_VOICE: VoiceHandle = {
  stop: () => {},
  stopAt: () => {},
  nextLoopTime: 0,
  startTime: 0,
  endTime: 0,
}

/** A Session View slot that is currently sounding, so it can loop. */
interface PlayingClip {
  trackId: TrackId
  slotIndex: number
  /** Current voice plus any iterations already handed to the audio clock. */
  voices: VoiceHandle[]
  /** AudioContext time at which the next iteration should start. */
  nextLoopTime: number
}

/** A built voice: `output` is what gets connected to a track chain. */
interface Voice {
  /** Every source that must be started and stopped together. */
  sources: AudioScheduledSourceNode[]
  /** Convenience reference, used for pitch envelopes. */
  source: AudioScheduledSourceNode
  output: AudioNode
  schedule: (startTime: number, duration: number) => void
  release: number
}

export class WebAudioEngine implements DddEngine {
  private ctx: AudioContext | null = null
  private masterGain: GainNode | null = null
  private masterAnalyser: AnalyserNode | null = null
  /** Smoothed master-bus levels for the transport meter. */
  private masterSmoothedPeak = 0
  private masterSmoothedRms = 0

  private project: Project | null = null
  private chains = new Map<TrackId, TrackChain>()

  private playing = false
  /** Metronome (click) on/off — a transport setting, not stored in the project. */
  private metronome = false
  /** AudioContext time when playback last started. */
  private startCtxTime = 0
  /** Beat position when playback last started. */
  private startBeat = 0

  private activeClips = new Map<string, PlayingClip>()
  /** Arrangement clips already handed to the audio clock during this play. */
  private arrangementFired = new Set<string>()
  private arrangementVoices: { trackId: TrackId; voice: VoiceHandle }[] = []
  /** Host time before which the timeline must not resume on that track. */
  private arrangementResumeAt = new Map<TrackId, number>()
  /**
   * Clip-slot UI changes that must wait for the quantise line.
   * The audio is already scheduled; this only flips the button on time.
   */
  private queuedClipStates: {
    trackId: TrackId
    slotIndex: number
    state: ClipPlaybackState
    at: number
  }[] = []
  private triggers = new Map<TriggerHandle, VoiceHandle>()
  /** Sequencer notes the lookahead owns. Pad triggers stay in `triggers`. */
  private scheduledNotes: VoiceHandle[] = []
  /** Next absolute grid index to hand to the audio clock. Null while stopped. */
  private nextStepRaw: number | null = null
  /** Next beat index for the metronome. Null while stopped. */
  private nextMetronomeBeat: number | null = null
  /** Last grid index painted on the step buttons. */
  private paintedRaw = -1
  /** Live microphone input per track. */
  private micStreams = new Map<TrackId, MediaStream>()
  private micNodes = new Map<TrackId, MediaStreamAudioSourceNode>()
  private triggerCounter = 0
  private rafId: number | null = null
  private schedulerId: number | null = null
  private frame = 0
  private meterBuf: Float32Array<ArrayBuffer> = new Float32Array(2048)

  private handlers = new Map<keyof EngineEvents, Set<AnyHandler>>()

  // ---- recording state --------------------------------------------------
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
    this.masterGain.gain.value = 0.85
    this.masterAnalyser = this.ctx.createAnalyser()
    this.masterAnalyser.fftSize = 2048
    this.masterGain.connect(this.masterAnalyser)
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
    this.rebuildChains()
    this.syncMasterVolume()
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
  }

  // ---- transport -------------------------------------------------------

  async play(sceneIndex?: number): Promise<void> {
    const ctx = this.ctx
    const project = this.project
    if (!ctx || !project) return
    // Browsers block audio until a user gesture; this is the unlock point.
    if (ctx.state === 'suspended') await ctx.resume()
    if (!this.playing) this.beginTransport()

    if (typeof sceneIndex === 'number') {
      // An empty slot in the scene stops that track, on the same grid line
      // as the clips that do launch. That is how a scene replaces what is playing.
      const when = this.nextLaunchTime()
      for (const track of project.tracks) {
        if (getSlot(project, track.id, sceneIndex)) this.launchClip(track.id, sceneIndex, false)
        else this.stopTrackClips(track.id, when)
      }
    }
    // One pass after every track has claimed or released its slot, so the
    // timeline does not start a voice the scene is about to replace.
    this.scheduleAhead()
  }

  /** Start the clock on the current bar. Safe to call only when audio is already resumed. */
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
    // Schedule the downbeat in this same turn. Waiting for the interval
    // would put the first note a frame late.
    this.scheduleAhead()
    this.emitTransport()
  }

  stop(): void {
    if (!this.playing) return
    this.playing = false
    this.nextStepRaw = null
    this.nextMetronomeBeat = null
    this.queuedClipStates = []
    // Notes that have not started yet must not sound after stop.
    // Notes that already started are left to finish their short envelope.
    this.cancelFutureSequencerNotes()
    this.stopAllClips()
    this.stopArrangement()
    this.emitTransport()
  }

  getTransportSnapshot(): TransportSnapshot {
    const bpm = this.project?.bpm ?? 120
    return { playing: this.playing, bpm, positionBeats: this.playing ? this.currentBeat() : this.startBeat }
  }

  // ---- clips -----------------------------------------------------------

  launchClip(trackId: TrackId, slotIndex: number, schedule = true): void {
    const project = this.project
    const ctx = this.ctx
    if (!project || !ctx) return
    const clip = getSlot(project, trackId, slotIndex)
    if (!clip) return
    // The click is the gesture that unlocks audio. Come back once it is running
    // so the transport anchor and the clip share one clock.
    if (ctx.state === 'suspended') {
      void ctx.resume().then(() => this.launchClip(trackId, slotIndex, schedule))
      return
    }
    const idle = !this.playing
    if (idle) this.beginTransport()
    // Idle launch starts on this click. A launch into a running transport
    // waits for the project grid (the Rejilla control).
    const when = idle ? ctx.currentTime : this.nextLaunchTime()
    this.stopTrackClips(trackId, when)
    // The stop queued above would darken this slot before the new clip lights it.
    this.dropQueuedClip(trackId, slotIndex)
    const voice = this.spawnVoice(trackId, clip, 1, 1, when)
    if (voice === NO_VOICE) return
    this.activeClips.set(clipKey(trackId, slotIndex), {
      trackId,
      slotIndex,
      voices: [voice],
      nextLoopTime: voice.nextLoopTime,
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
    const key = clipKey(trackId, slotIndex)
    if (!this.activeClips.has(key)) return
    const when = this.playing ? this.nextLaunchTime() : ctx.currentTime
    this.releaseClipAt(trackId, slotIndex, when)
    this.dropQueuedClip(trackId, slotIndex)
    this.queueClipState(trackId, slotIndex, 'stopped', when)
    // The timeline can take the track back once the session clip lets go.
    this.releaseArrangement(trackId, when)
  }

  /** Host time of the grid line the next session gesture should land on. */
  private nextLaunchTime(): number {
    const ctx = this.ctx
    const project = this.project
    if (!ctx || !project) return 0
    return nextGridTime(
      ctx.currentTime,
      this.startBeat,
      this.startCtxTime,
      project.bpm,
      this.gridBeats(),
    )
  }

  /**
   * Stop every sounding clip on one track at `when`.
   * One track plays one session clip. Launching a new slot replaces the old one
   * on the same line, instead of stacking both.
   */
  private stopTrackClips(trackId: TrackId, when: number): void {
    this.releaseArrangement(trackId, when)
    const row = this.project?.slots[trackId] ?? []
    row.forEach((clip, index) => {
      if (!clip || !this.activeClips.has(clipKey(trackId, index))) return
      this.releaseClipAt(trackId, index, when)
      this.dropQueuedClip(trackId, index)
      this.queueClipState(trackId, index, 'stopped', when)
    })
  }

  /** Drop a clip from the loop scheduler and end its voices at `when`. */
  private releaseClipAt(trackId: TrackId, slotIndex: number, when: number): void {
    const key = clipKey(trackId, slotIndex)
    const entry = this.activeClips.get(key)
    if (!entry) return
    this.activeClips.delete(key)
    for (const voice of entry.voices) voice.stopAt(when)
  }

  private queueClipState(
    trackId: TrackId,
    slotIndex: number,
    state: ClipPlaybackState,
    at: number,
  ): void {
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

  /** Apply slot changes whose grid line has arrived. */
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

  setArmedClip(trackId: TrackId, slotIndex: number): void {
    // Phase 1: global-arm launching arrives with the Phase 2 transport rework.
    this.emit('clipStateChange', trackId, slotIndex, 'triggered')
  }

  // ---- generic clip triggering (pads, arrangement) ----------------------

  triggerNote(
    trackId: TrackId,
    clip: Clip,
    semitones: number,
    velocity: number,
  ): TriggerHandle {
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

  /**
   * Build, connect and start one voice.
   * Does not touch Session View state; that is the caller's business.
   */
  private spawnVoice(
    trackId: TrackId,
    clip: Clip,
    pitchRatio = 1,
    velocity = 1,
    when?: number,
  ): VoiceHandle {
    const ctx = this.ctx
    const project = this.project
    const chain = this.chains.get(trackId)
    if (!ctx || !project || !chain) return NO_VOICE

    const lengthSeconds = clipLengthSeconds(clip.lengthBeats, project.bpm)
    const start = when ?? ctx.currentTime

    const voice = this.createVoice(ctx, clip, pitchRatio, velocity)
    // A gate in front of the track, so a quantised stop can silence the voice
    // without a second source.stop(). The source is already booked to end
    // with the clip, and the audio clock rejects a second stop.
    const gate = ctx.createGain()
    voice.output.connect(gate)
    gate.connect(chain.input)

    voice.schedule(start, lengthSeconds)
    for (const src of voice.sources) src.start(start)
    const stopAt = start + lengthSeconds + voice.release + 0.05
    for (const src of voice.sources) src.stop(stopAt)

    const cut = (at?: number): void => {
      const now = ctx.currentTime
      const when = at ?? now
      const cancel = at === undefined || start >= when - 0.0005
      try {
        gate.gain.cancelScheduledValues(when)
        gate.gain.setValueAtTime(0, cancel ? now : when)
      } catch {
        // The gate is already gone.
      }
      if (cancel) {
        try {
          gate.disconnect()
        } catch {
          // Already disconnected by an earlier stop.
        }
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

  setTrackParam(trackId: TrackId, param: TrackParam, value: number): void {
    const chain = this.chains.get(trackId)
    if (!chain) return
    if (param === 'volume') {
      chain.storedVolume = value
      this.applyGain(chain)
    }
    if (param === 'pan') chain.panner.pan.value = clamp(value, -1, 1)
  }

  setTrackAudibility(trackId: TrackId, audible: boolean): void {
    const chain = this.chains.get(trackId)
    if (!chain || !this.project) return
    const track = this.project.tracks.find((t) => t.id === trackId)
    if (!track) return
    chain.gain.gain.value = audible ? chain.storedVolume : 0
    this.emit('trackChange', trackId)
  }

  setMasterVolume(value: number): void {
    const ctx = this.ctx
    if (!ctx || !this.masterGain) return
    this.masterGain.gain.setTargetAtTime(clamp(value, 0, 2), ctx.currentTime, 0.01)
  }

  /** Push the project's master level into the audio graph. */
  private syncMasterVolume(): void {
    const ctx = this.ctx
    if (!ctx || !this.masterGain || !this.project) return
    const value = Number.isFinite(this.project.masterVolume)
      ? clamp(this.project.masterVolume, 0, 2)
      : DEFAULT_MASTER_VOLUME
    this.masterGain.gain.setTargetAtTime(value, ctx.currentTime, 0.01)
  }

  /** Push the project's mixer state into the audio graph. */
  syncMixer(): void {
    if (!this.project) return
    for (const track of this.project.tracks) {
      const chain = this.chains.get(track.id)
      if (!chain) continue
      chain.storedVolume = track.mixer.volume
      chain.panner.pan.value = track.mixer.pan
      this.applyGain(chain)
    }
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
      peaks: computePeaks(buffer),
      buffer,
    }
  }

  exportAssetAsWav(assetId: AssetId): Blob | null {
    const buffer = this.project?.assets[assetId]?.buffer
    if (!buffer) return null
    return audioBufferToWav(buffer)
  }

  // ---- live microphone -------------------------------------------------

  /**
   * Route the live microphone into a track, through its whole insert chain.
   *
   * The browser owns permission and the capture device, so this only hands
   * the engine a stream to connect. Latency is whatever Web Audio gives
   * us, which is not real-time grade; Phase 2 replaces this.
   */
  async requestMicrophone(trackId: TrackId): Promise<void> {
    const ctx = this.ctx
    const chain = this.chains.get(trackId)
    if (!ctx || !chain) throw new Error('Pista no encontrada.')
    if (this.micStreams.has(trackId)) return

    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        // Voice processing needs the raw signal; browser's own tuning only
        // adds latency and, in this case, artefacts.
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false,
      },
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

  /**
   * Push sequencer edits into the engine.
   *
   * The engine keeps its own copy of the project (AD-001), so sequencer and
   * mixer changes are mirrored here instead of reloading the whole project on
   * every click.
   */
  setTrackSequencer(trackId: TrackId, sequencer: TrackSequencer | null): void {
    const project = this.project
    if (!project) return
    this.project = {
      ...project,
      tracks: project.tracks.map((track) =>
        track.id === trackId ? { ...track, sequencer } : track,
      ),
    }
    // Notes already queued in the lookahead were built from the old pattern.
    if (this.playing) this.rewindScheduler()
  }

  /**
   * Mirror tempo and the quantise grid into the engine.
   *
   * The engine keeps its own project copy. A tempo edit that only updates
   * React state would leave the clock at the old tempo. While playing, the
   * clock is re-anchored at the current beat so the playhead does not jump.
   */
  setTransportSettings(bpm: number, gridBeats: number): void {
    const project = this.project
    const ctx = this.ctx
    if (!project) return
    const safeBpm = clamp(bpm, 1, 999)
    const safeGrid = clamp(gridBeats, 0.0625, 16)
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
    // The whole effect is muted rather than rewired, so toggling is instant
    // and a bypassed effect keeps its parameter values.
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
      dispose: () => {
        nodes.dispose()
        bypass.disconnect()
      },
    }
  }

  /** input -> effect1 -> effect2 -> ... -> gain */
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

  // ---- recording -------------------------------------------------------

  async startRecording(): Promise<void> {
    if (this.recording) return
    const ctx = this.ctx
    if (!ctx) throw new Error('El motor de audio no está iniciado.')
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
      // Never leave the UI waiting if the worklet does not answer.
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
      peaks: computePeaks(buffer),
      buffer,
    }
  }

  isRecording(): boolean {
    return this.recording
  }

  /** Seconds captured so far, for the on-screen counter. */
  getRecordedSeconds(): number {
    const ctx = this.ctx
    if (!ctx || !this.recording) return 0
    return ctx.currentTime - this.recordStartCtxTime
  }

  private async ensureRecorder(): Promise<void> {
    const ctx = this.ctx
    if (!ctx) throw new Error('El motor de audio no está iniciado.')
    if (this.recorderNode) return
    if (typeof ctx.audioWorklet === 'undefined') {
      throw new Error(
        'Este navegador no soporta AudioWorklet, necesario para grabar loops. Prueba con Chrome, Edge o Firefox actualizados.',
      )
    }
    await ctx.audioWorklet.addModule(RECORDER_WORKLET_URL)

    this.recorderNode = new AudioWorkletNode(ctx, 'ddd-recorder', {
      numberOfInputs: 1,
      numberOfOutputs: 0,
      channelCount: 2,
    })
    this.recorderNode.port.onmessage = (event: MessageEvent) => {
      const data = event.data as
        | { type: 'stereo'; left: ArrayBuffer; right: ArrayBuffer; sampleRate: number }
        | undefined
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

    // Tap the master bus without changing what the speakers hear.
    this.masterGain?.connect(this.recorderNode)
  }

  // ---- events ----------------------------------------------------------

  on<K extends keyof EngineEvents>(event: K, handler: EngineEvents[K]): () => void {
    let set = this.handlers.get(event) as Set<EngineEvents[K]> | undefined
    if (!set) {
      set = new Set<EngineEvents[K]>()
      this.handlers.set(event, set as unknown as Set<AnyHandler>)
    }
    set.add(handler)
    return () => {
      set.delete(handler)
    }
  }

  private emit<K extends keyof EngineEvents>(
    event: K,
    ...args: Parameters<EngineEvents[K]>
  ): void {
    const set = this.handlers.get(event) as Set<EngineEvents[K]> | undefined
    if (!set) return
    for (const handler of set) {
      try {
        // The generic handler signature is not a spreadable tuple; widen it.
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

  private rebuildChains(): void {
    const ctx = this.ctx
    const project = this.project
    if (!ctx || !project) return

    for (const chain of this.chains.values()) {
      for (const effect of chain.effects) effect.dispose()
      chain.input.disconnect()
      chain.gain.disconnect()
      chain.panner.disconnect()
      chain.analyser.disconnect()
    }
    this.chains.clear()

    for (const track of project.tracks) this.attachTrack(track)
  }

  /**
   * Mirror slots, the timeline and newly added tracks.
   * Does not rebuild chains that are already sounding.
   */
  syncProject(project: Project): void {
    this.project = project
    for (const track of project.tracks) this.attachTrack(track)
    this.syncMasterVolume()
  }

  /** Build the mixer chain for a track that does not have one yet. */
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
      input,
      effects: [],
      gain,
      panner,
      analyser,
      smoothedPeak: 0,
      smoothedRms: 0,
      storedVolume: track.mixer.volume,
    }

    for (const instance of track.devices ?? []) {
      const built = this.buildEffectNode(instance)
      if (built) chain.effects.push(built)
    }
    this.relinkChain(chain)

    this.chains.set(track.id, chain)
    this.applyGain(chain, isTrackAudible(project, track))
  }

  private applyGain(chain: TrackChain, audible?: boolean): void {
    const ctx = this.ctx
    if (!ctx) return
    const raw = chain.storedVolume
    const target = !Number.isFinite(raw) ? 0 : audible === false ? 0 : clamp(raw, 0, 2)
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

  /** Whole-bar origin, so restarting mid-phrase keeps looping stable. */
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
      // A second wake, in case the interval is late. scheduleAhead is safe to
      // call twice: the cursor only moves forward.
      this.scheduleAhead()
      if (this.playing) this.paintSequencer()
      // ~30 Hz is plenty for the playhead and meters, and keeps React quiet.
      if (this.frame % 2 === 0) {
        this.publishMeters()
        if (this.playing) this.emitTransport()
      }
    }
    this.rafId = requestAnimationFrame(tick)
    this.schedulerId = window.setInterval(() => this.scheduleAhead(), SCHEDULER_INTERVAL_MS)
  }

  /**
   * Hand the next slice of musical time to the audio clock.
   * Runs from a short interval, not from the screen refresh.
   */
  private scheduleAhead(): void {
    if (!this.playing) return
    this.scheduleSequencers()
    this.scheduleMetronome()
    this.scheduleLoops()
    this.scheduleArrangement()
    this.pruneScheduledNotes()
  }

  /** One session clip on a track replaces the timeline until that clip stops. */
  private sessionOwns(trackId: TrackId): boolean {
    for (const entry of this.activeClips.values()) {
      if (entry.trackId === trackId) return true
    }
    return false
  }

  /**
   * Hand arrangement clips to the clock when the playhead reaches them.
   * A clip already sounding is remembered so the next tick does not stack it.
   */
  private scheduleArrangement(): void {
    const ctx = this.ctx
    const project = this.project
    if (!ctx || !project) return
    const now = ctx.currentTime
    const beatNow = this.currentBeat()
    const beatHorizon = contextTimeToBeat(
      now + LOOKAHEAD_SEC,
      this.startBeat,
      this.startCtxTime,
      project.bpm,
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
      const placed: Clip = { ...clip, lengthBeats: Math.max(0.01, remain) }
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

  /** Stop timeline voices on one track and let them be scheduled again later. */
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

  /**
   * Queue sequencer notes whose beat falls inside the lookahead window.
   * The start time is the beat's own audio time, not "whenever this woke".
   */
  private scheduleSequencers(): void {
    const ctx = this.ctx
    const project = this.project
    if (!ctx || !project || this.nextStepRaw === null) return

    const grid = this.gridBeats()
    const now = ctx.currentTime
    const planned = planSteps(
      this.nextStepRaw,
      grid,
      now,
      now + LOOKAHEAD_SEC,
      this.startBeat,
      this.startCtxTime,
      project.bpm,
    )
    this.nextStepRaw = planned.nextRaw

    for (const step of planned.steps) {
      if (step.when === null) continue
      this.fireStep(step.raw, grid, step.when)
    }
  }

  /** Schedule every track's event for one absolute grid index. */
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
        track.id,
        track.color,
        seq,
        hit.semitone,
        hit.velocity,
        hit.stepIndex,
        grid,
        when,
      )
    }
  }

  /** Build one sequencer voice and remember it so stop can cancel it. */
  private fireSequencerNote(
    trackId: TrackId,
    color: string,
    seq: TrackSequencer,
    semitones: number,
    velocity: number,
    stepIndex: number,
    grid: number,
    when: number,
  ): void {
    const clip: Clip = {
      id: `seq-${trackId}-${stepIndex}`,
      name: seq.source === 'osc' ? 'Osciladores' : (VOICE_LABELS[seq.voice] ?? seq.voice),
      color,
      lengthBeats: grid,
      content:
        seq.source === 'osc'
          ? { kind: 'osc', patch: seq.osc }
          : { kind: 'synth', voice: seq.voice },
    }
    const ratio = Math.pow(2, semitones / 12)
    const amp = Math.min(1, Math.max(0.05, velocity))
    const voice = this.spawnVoice(trackId, clip, ratio, amp, when)
    if (voice === NO_VOICE) return
    this.scheduledNotes.push(voice)
  }

  /**
   * Light the step the playhead is on. This follows the beat that is sounding,
   * not the beat that was queued ahead, so the buttons stay with the audio.
   */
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
        continue
      }
      this.emit('sequencerStep', track.id, stepIndexFor(seq.steps.length, raw))
    }
  }

  /**
   * Queue the next iterations of each looping clip at their exact audio time.
   * Restarting "now" when a frame notices the loop has ended makes every
   * repetition a little late, and that lateness adds up.
   */
  private scheduleLoops(): void {
    const ctx = this.ctx
    const project = this.project
    if (!ctx || !project || !this.playing) return
    const now = ctx.currentTime
    const horizon = now + LOOKAHEAD_SEC

    for (const entry of this.activeClips.values()) {
      entry.voices = entry.voices.filter((voice) => {
        if (voice.endTime >= now) return true
        voice.stop()
        return false
      })

      const clip = getSlot(project, entry.trackId, entry.slotIndex)
      if (!clip) continue
      const lengthSeconds = clipLengthSeconds(clip.lengthBeats, project.bpm)
      // A boundary missed by more than the late window (clip launched while
      // stopped, or a long stall) restarts from now. Chasing the old grid
      // would leave a hole of almost a whole loop.
      let cursor = entry.nextLoopTime
      if (cursor < now - LATE_WINDOW_SEC) cursor = now
      const plan = planLoopStarts(cursor, lengthSeconds, now, horizon)
      for (const when of plan.starts) {
        const voice = this.spawnVoice(entry.trackId, clip, 1, 1, when)
        if (voice === NO_VOICE) break
        entry.voices.push(voice)
      }
      entry.nextLoopTime = plan.nextStart
    }
  }

  /** Hand the metronome clicks inside the lookahead window to the audio clock. */
  private scheduleMetronome(): void {
    const ctx = this.ctx
    const project = this.project
    if (!ctx || !project || !this.metronome || this.nextMetronomeBeat === null) return
    const beatsPerBar = project.timeSignature[0]
    const planned = planSteps(
      this.nextMetronomeBeat,
      1,
      ctx.currentTime,
      ctx.currentTime + LOOKAHEAD_SEC,
      this.startBeat,
      this.startCtxTime,
      project.bpm,
    )
    this.nextMetronomeBeat = planned.nextRaw
    for (const step of planned.steps) {
      if (step.when === null) continue
      this.scheduleClick(step.when, step.beat % beatsPerBar === 0)
    }
  }

  /** One short click on the master bus; the accent marks the bar downbeat. */
  private scheduleClick(when: number, accent: boolean): void {
    const ctx = this.ctx
    if (!ctx) return
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.type = 'triangle'
    osc.frequency.value = accent ? 1500 : 1000
    const peak = accent ? 0.5 : 0.3
    gain.gain.setValueAtTime(0.0001, when)
    gain.gain.linearRampToValueAtTime(peak, when + 0.002)
    gain.gain.exponentialRampToValueAtTime(0.0001, when + 0.045)
    osc.connect(gain)
    // The click is a monitoring aid: straight to the speakers, not the master
    // bus, so loop recordings never capture it.
    gain.connect(ctx.destination)
    osc.start(when)
    osc.stop(when + 0.05)
  }

  /**
   * Drop sequencer notes that have not started. Notes already sounding are kept
   * so a short drum hit is not chopped when the pattern changes.
   */
  private cancelFutureSequencerNotes(now = this.ctx?.currentTime ?? 0): void {
    const keep: VoiceHandle[] = []
    for (const voice of this.scheduledNotes) {
      if (voice.startTime > now + COMMIT_SEC) voice.stop()
      else keep.push(voice)
    }
    this.scheduledNotes = keep
  }

  private stopScheduledNotes(): void {
    for (const voice of this.scheduledNotes) voice.stop()
    this.scheduledNotes = []
  }

  private pruneScheduledNotes(): void {
    const now = this.ctx?.currentTime ?? 0
    if (this.scheduledNotes.length === 0) return
    this.scheduledNotes = this.scheduledNotes.filter((voice) => {
      if (voice.endTime >= now) return true
      voice.stop()
      return false
    })
  }

  /**
   * After a pattern or tempo edit, rebuild the lookahead from the next beat
   * that has not started. The beat already sounding is left alone.
   */
  private rewindScheduler(): void {
    const ctx = this.ctx
    if (!this.playing || !ctx) return
    const now = ctx.currentTime
    this.cancelFutureSequencerNotes(now)
    const grid = this.gridBeats()
    let raw = Math.floor(this.currentBeat() / grid)
    for (let i = 0; i < 16; i += 1) {
      if (this.beatToTime(raw * grid) > now + COMMIT_SEC) break
      raw += 1
    }
    this.nextStepRaw = raw
    this.paintedRaw = -1
    this.scheduleAhead()
  }

  private publishMeters(): void {
    const project = this.project
    if (!project) return
    for (const track of project.tracks) {
      const chain = this.chains.get(track.id)
      if (!chain) continue
      chain.analyser.getFloatTimeDomainData(this.meterBuf)
      let peak = 0
      let sum = 0
      for (let i = 0; i < this.meterBuf.length; i += 1) {
        const sample = this.meterBuf[i] ?? 0
        const abs = Math.abs(sample)
        if (abs > peak) peak = abs
        sum += sample * sample
      }
      const rms = Math.sqrt(sum / this.meterBuf.length)
      // Fall-off so the meter decays rather than flickering.
      chain.smoothedPeak = Math.max(peak, chain.smoothedPeak * 0.82)
      chain.smoothedRms = Math.max(rms, chain.smoothedRms * 0.82)
      this.emit('meterUpdate', track.id, {
        peak: chain.smoothedPeak,
        rms: chain.smoothedRms,
      } satisfies TrackMeter)
    }

    if (this.masterAnalyser) {
      this.masterAnalyser.getFloatTimeDomainData(this.meterBuf)
      let peak = 0
      let sum = 0
      for (let i = 0; i < this.meterBuf.length; i += 1) {
        const sample = this.meterBuf[i] ?? 0
        const abs = Math.abs(sample)
        if (abs > peak) peak = abs
        sum += sample * sample
      }
      const rms = Math.sqrt(sum / this.meterBuf.length)
      this.masterSmoothedPeak = Math.max(peak, this.masterSmoothedPeak * 0.82)
      this.masterSmoothedRms = Math.max(rms, this.masterSmoothedRms * 0.82)
      this.emit('masterMeter', {
        peak: this.masterSmoothedPeak,
        rms: this.masterSmoothedRms,
      } satisfies TrackMeter)
    }
  }

  // ---- voice construction ----------------------------------------------

  /**
   * Four oscillators into one lowpass and one envelope.
   * Oscillator 2 can pull the pitch of oscillator 1 (FM amount on the patch).
   * The note's pitch is the project scale root, shifted by `pitchRatio`.
   */
  private createOscVoice(ctx: AudioContext, raw: OscPatch, pitchRatio: number, velocity: number): Voice {
    const patch = sanitizeOscPatch(raw)
    const scale = this.project?.scale
    const root = scaleRootHz(scale?.octave ?? 4, scale?.root ?? 0)
    const base = root * (pitchRatio > 0 ? pitchRatio : 1)
    const amp = Math.min(1, Math.max(0, velocity))

    const mix = ctx.createGain()
    mix.gain.value = 1
    const sources: AudioScheduledSourceNode[] = []
    const nodes: OscillatorNode[] = []

    for (const part of patch.oscillators) {
      const osc = ctx.createOscillator()
      osc.type = part.wave
      const freq = Math.min(12000, Math.max(20, base * 2 ** part.octave * 2 ** (part.detune / 1200)))
      osc.frequency.value = freq
      const level = ctx.createGain()
      level.gain.value = part.on ? part.level * 0.22 * amp : 0
      osc.connect(level)
      level.connect(mix)
      nodes.push(osc)
      sources.push(osc)
    }

    const carrier = nodes[0]
    const modulator = nodes[1]
    // Oscillator 2 only modulates while it is switched on. Its level can stay
    // at 0, which is how the bell preset keeps the modulator out of the mix.
    if (carrier && modulator && patch.oscillators[1]?.on && patch.fm > 0.001) {
      const fm = ctx.createGain()
      fm.gain.value = patch.fm * carrier.frequency.value * 3
      modulator.connect(fm)
      fm.connect(carrier.frequency)
    }

    const filter = ctx.createBiquadFilter()
    filter.type = 'lowpass'
    filter.frequency.value = patch.cutoff
    filter.Q.value = patch.resonance
    mix.connect(filter)

    const env = ctx.createGain()
    env.gain.value = 0
    filter.connect(env)

    const tonal = carrier ?? ctx.createOscillator()
    const spec: VoiceSpec = {
      attack: patch.attack,
      decay: patch.decay,
      sustain: patch.sustain,
      release: patch.release,
    }

    return {
      sources,
      source: tonal,
      output: env,
      release: patch.release,
      schedule: (startTime: number, duration: number) => {
        this.scheduleEnvelope(sources, 1, tonal, env, spec, startTime, duration)
        this.scheduleOscFilter(filter, patch, startTime, duration)
      },
    }
  }

  /** Open the lowpass at the attack, then let it fall back to the cutoff. */
  private scheduleOscFilter(filter: BiquadFilterNode, patch: OscPatch, t0: number, duration: number): void {
    const floor = Math.min(12000, Math.max(40, patch.cutoff))
    const peak = Math.min(12000, Math.max(floor, floor + patch.filterEnv * (6000 - floor)))
    const freq = filter.frequency
    freq.cancelScheduledValues(t0)
    freq.setValueAtTime(peak, t0)
    if (peak <= floor * 1.02) return
    const end = t0 + Math.max(0.01, Math.min(duration, patch.attack + patch.decay))
    freq.exponentialRampToValueAtTime(floor, end)
  }

  private createVoice(ctx: AudioContext, clip: Clip, pitchRatio = 1, velocity = 1): Voice {
    // Real audio: use the decoded buffer rather than a synth voice.
    if (clip.content.kind === 'audio') {
      const buffer = this.project?.assets[clip.content.assetId]?.buffer
      if (buffer) return this.createBufferVoice(ctx, buffer, clip.lengthBeats)
    }
    if (clip.content.kind === 'osc') {
      return this.createOscVoice(ctx, clip.content.patch, pitchRatio, velocity)
    }
    const spec: VoiceSpec =
      clip.content.kind === 'synth'
        ? (VOICES[clip.content.voice] ?? VOICES.pad)
        : VOICES.pad

    const sources: AudioScheduledSourceNode[] = []
    const mixGains: GainNode[] = []

    // Tonal part.
    const tonal: AudioScheduledSourceNode = this.createOscillator(ctx, spec, pitchRatio)
    const tonalGain = ctx.createGain()
    tonalGain.gain.value = (spec.noise ? 0 : 1 - (spec.noiseMix ?? 0)) * velocity
    tonal.connect(tonalGain)
    sources.push(tonal)
    mixGains.push(tonalGain)

    // Noise part: either the whole voice, or blended with the tone.
    if (spec.noise || (spec.noiseMix ?? 0) > 0) {
      const noise = this.createNoiseSource(ctx)
      const noiseGain = ctx.createGain()
      noiseGain.gain.value = (spec.noise ? 1 : spec.noiseMix ?? 0) * velocity
      noise.connect(noiseGain)
      sources.push(noise)
      mixGains.push(noiseGain)
    }

    const input: AudioNode = mixGains[0] ?? tonalGain
    for (const gain of mixGains.slice(1)) {
      gain.connect(input)
    }

    let node: AudioNode = input

    if (spec.filterHz) {
      const filter = ctx.createBiquadFilter()
      filter.type = spec.filterType ?? 'lowpass'
      filter.frequency.value = spec.filterHz
      filter.Q.value = spec.filterQ ?? 1
      node.connect(filter)
      node = filter
    }

    const env = ctx.createGain()
    env.gain.value = 0
    node.connect(env)

    return {
      sources,
      source: sources[0] ?? tonal,
      output: env,
      release: spec.release,
      schedule: (startTime: number, duration: number) => {
        this.scheduleEnvelope(sources, pitchRatio, tonal, env, spec, startTime, duration)
      },
    }
  }

  /**
   * Voice backed by an imported audio file.
   *
   * The clip's length in beats is authoritative: the buffer is stretched or
   * truncated to fit, which is the "warp" behaviour the musician expects.
   */
  private createBufferVoice(ctx: AudioContext, buffer: AudioBuffer, lengthBeats: number): Voice {
    const bpm = this.project?.bpm ?? 120
    const targetSeconds = Math.max(0.02, (lengthBeats * SECONDS_PER_MINUTE) / bpm)
    const source = ctx.createBufferSource()
    source.buffer = buffer
    source.playbackRate.value = buffer.duration / targetSeconds

    const env = ctx.createGain()
    env.gain.value = 1
    source.connect(env)

    return {
      sources: [source],
      source,
      output: env,
      release: 0.02,
      schedule: (startTime: number, duration: number) => {
        // Short fade in/out so looping does not click.
        const fade = Math.min(0.01, duration / 4)
        env.gain.setValueAtTime(0, startTime)
        env.gain.linearRampToValueAtTime(1, startTime + fade)
        env.gain.setValueAtTime(1, startTime + Math.max(fade, duration - fade))
        env.gain.linearRampToValueAtTime(0, startTime + duration)
      },
    }
  }

  private createOscillator(ctx: AudioContext, spec: VoiceSpec, pitchRatio = 1): OscillatorNode {
    const osc = ctx.createOscillator()
    osc.type = spec.waveform ?? 'sawtooth'
    osc.frequency.value = (spec.frequency ?? 220) * pitchRatio
    osc.detune.value = spec.detune ?? 0
    return osc
  }

  private createNoiseSource(ctx: AudioContext): AudioBufferSourceNode {
    const frames = Math.floor(ctx.sampleRate * 0.5)
    const buffer = ctx.createBuffer(1, frames, ctx.sampleRate)
    const data = buffer.getChannelData(0)
    for (let i = 0; i < frames; i += 1) {
      data[i] = Math.random() * 2 - 1
    }
    const src = ctx.createBufferSource()
    src.buffer = buffer
    return src
  }

  private scheduleEnvelope(
    sources: AudioScheduledSourceNode[],
    pitchRatio: number,
    tonal: AudioScheduledSourceNode,
    env: GainNode,
    spec: VoiceSpec,
    t0: number,
    duration: number,
  ): void {
    const { attack, decay, sustain, release } = spec
    const sustainLevel = Math.max(sustain, 0)

    // Keep attack+decay inside the clip so percussive voices actually stop.
    const shapeTime = Math.min(attack + decay, duration)

    if (spec.pitchEnvelope && tonal instanceof OscillatorNode) {
      const ratio = pitchRatio || 1
      const from = spec.pitchEnvelope.from * ratio
      const to = spec.pitchEnvelope.to * ratio
      const time = spec.pitchEnvelope.time
      tonal.frequency.setValueAtTime(from, t0)
      tonal.frequency.exponentialRampToValueAtTime(Math.max(to, RAMP_FLOOR), t0 + time)
    }
    void sources

    const g = env.gain
    g.cancelScheduledValues(t0)
    g.setValueAtTime(RAMP_FLOOR, t0)
    g.linearRampToValueAtTime(1, t0 + Math.min(attack, shapeTime))
    g.linearRampToValueAtTime(Math.max(sustainLevel, RAMP_FLOOR), t0 + shapeTime)
    if (duration > shapeTime) {
      g.setValueAtTime(sustainLevel, t0 + duration)
    }
    g.linearRampToValueAtTime(RAMP_FLOOR, t0 + duration + release)
  }
}

// ---- helpers ------------------------------------------------------------

function clipKey(trackId: TrackId, slotIndex: number): string {
  return `${trackId}:${slotIndex}`
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

/** Keep the unused-import checker honest about types we re-export for callers. */
export type { ClipPlaybackState }
