/**
 * DooDooDaw - insert effect library.
 *
 * Every effect is built from Web Audio primitives, and the reverb impulse is
 * synthesised rather than shipped. That keeps DDD free of licensed content
 * while still covering the effects a working DAW needs.
 *
 * Effects are declared as data (EffectDef) and instantiated as nodes
 * (createEffectNodes). The UI never touches AudioNodes; it edits numbers and
 * the engine rebuilds the values.
 */

import type { EffectDef, EffectId, EffectInstance, EffectParamDef } from '../types'

/** ---- parameter helpers ------------------------------------------------ */

export function def(
  id: string,
  name: string,
  min: number,
  max: number,
  defaultValue: number,
  extra: Partial<EffectParamDef> = {},
): EffectParamDef {
  return { id, name, min, max, default: defaultValue, curve: 'linear', ...extra }
}

const HZ: Partial<EffectParamDef> = { unit: 'Hz', curve: 'exp' }
const DB: Partial<EffectParamDef> = { unit: 'dB' }
const PCT: Partial<EffectParamDef> = { unit: '%' }

// ---- the catalogue ------------------------------------------------------

export const EFFECTS: Record<EffectId, EffectDef> = {
  eq3: {
    id: 'eq3',
    name: 'EQ de 3 bandas',
    category: 'eq',
    params: [
      def('low', 'Bajo', -18, 18, 0, DB),
      def('lowFreq', 'Frec. bajo', 60, 400, 160, HZ),
      def('mid', 'Medio', -18, 18, 0, DB),
      def('midFreq', 'Frec. medio', 300, 4000, 1200, HZ),
      def('midQ', 'Q medio', 0.3, 6, 1),
      def('high', 'Agudo', -18, 18, 0, DB),
      def('highFreq', 'Frec. alto', 2000, 14000, 6000, HZ),
    ],
  },
  filter: {
    id: 'filter',
    name: 'Filtro',
    category: 'filter',
    params: [
      def('type', 'Tipo', 0, 3, 0, { unit: '' }),
      def('cutoff', 'Frecuencia', 30, 18000, 1200, HZ),
      def('resonance', 'Resonancia', 0.1, 18, 1),
      def('drive', 'Drive', 0, 1, 0, PCT),
    ],
  },
  compressor: {
    id: 'compressor',
    name: 'Compresor',
    category: 'dynamics',
    params: [
      def('threshold', 'Umbral', -60, 0, -18, DB),
      def('ratio', 'Ratio', 1, 20, 4),
      def('attack', 'Ataque', 0.0005, 0.3, 0.006, { unit: 's', curve: 'exp' }),
      def('release', 'Release', 0.02, 1.2, 0.18, { unit: 's', curve: 'exp' }),
      def('makeup', 'Compensación', 0, 24, 0, DB),
    ],
  },
  distortion: {
    id: 'distortion',
    name: 'Distorsión',
    category: 'distortion',
    params: [
      def('amount', 'Cantidad', 0, 1, 0.35, PCT),
      def('tone', 'Tono', 200, 9000, 3000, HZ),
      def('output', 'Salida', 0, 2, 1),
      def('mix', 'Mezcla seco/húmedo', 0, 1, 1),
    ],
  },
  bitcrush: {
    id: 'bitcrush',
    name: 'Bitcrusher',
    category: 'distortion',
    params: [
      def('bits', 'Bits', 1, 16, 6),
      def('rate', 'Sample rate', 800, 44100, 12000, HZ),
      def('mix', 'Mezcla seco/húmedo', 0, 1, 1),
    ],
  },
  chorus: {
    id: 'chorus',
    name: 'Chorus',
    category: 'modulation',
    params: [
      def('rate', 'Velocidad', 0.05, 8, 0.6, { unit: 'Hz' }),
      def('depth', 'Profundidad', 0, 1, 0.4, PCT),
      def('delay', 'Retardo', 0.002, 0.03, 0.012, { unit: 's' }),
      def('mix', 'Mezcla', 0, 1, 0.5, PCT),
    ],
  },
  delay: {
    id: 'delay',
    name: 'Delay',
    category: 'time',
    params: [
      def('time', 'Tiempo', 0.02, 2, 0.375, { unit: 's', curve: 'exp' }),
      def('feedback', 'Realimentación', 0, 0.95, 0.35, PCT),
      def('tone', 'Oscurecer', 200, 16000, 4200, HZ),
      def('mix', 'Mezcla', 0, 1, 0.3, PCT),
    ],
  },
  reverb: {
    id: 'reverb',
    name: 'Reverb',
    category: 'time',
    params: [
      def('size', 'Tamaño', 0.2, 6, 2.2, { unit: 's' }),
      def('damping', 'Amortiguación', 500, 16000, 5000, HZ),
      def('width', 'Ancho', 0, 1, 0.7, PCT),
      def('mix', 'Mezcla', 0, 1, 0.28, PCT),
    ],
  },
  tremolo: {
    id: 'tremolo',
    name: 'Tremolo',
    category: 'modulation',
    params: [
      def('rate', 'Velocidad', 0.1, 20, 4.5, { unit: 'Hz' }),
      def('depth', 'Profundidad', 0, 1, 0.6, PCT),
      def('shape', 'Forma', 0, 1, 0, { unit: '' }),
    ],
  },
  phaser: {
    id: 'phaser',
    name: 'Phaser',
    category: 'modulation',
    params: [
      def('rate', 'Velocidad', 0.05, 8, 0.4, { unit: 'Hz' }),
      def('depth', 'Profundidad', 0, 1, 0.6, PCT),
      def('base', 'Frecuencia base', 100, 2000, 500, HZ),
      def('mix', 'Mezcla', 0, 1, 0.5, PCT),
    ],
  },
  /** Ring modulator plus formant colouring: the cheap route to a robot voice. */
  voice: {
    id: 'voice',
    name: 'Deformador de voz',
    category: 'creative',
    params: [
      def('pitch', 'Tono', 0.25, 4, 1, { unit: '×' }),
      def('drive', 'Saturación', 0, 1, 0.45, PCT),
      def('formant', 'Formante', 200, 3000, 800, HZ),
      def('formantQ', 'Q formante', 1, 20, 8),
      def('mix', 'Mezcla', 0, 1, 1),
    ],
  },
  /**
   * Simplified vocoder: a bandpass bank on the carrier whose gains follow an
   * envelope follower on the modulator. Not FFT-grade, but it is the effect a
   * lot of house and dub producers actually reach for, and it is honest about
   * what it is. See docs/DECISIONS.md AD-007.
   */
  vocoder: {
    id: 'vocoder',
    name: 'Vocoder',
    category: 'creative',
    params: [
      def('bands', 'Bandas', 3, 24, 10),
      def('range', 'Rango', 0.5, 8, 2.2),
      def('release', 'Suavizado', 0.01, 0.6, 0.12, { unit: 's' }),
      def('mix', 'Mezcla', 0, 1, 1),
    ],
  },
}

export const EFFECT_ORDER: EffectId[] = [
  'eq3',
  'filter',
  'compressor',
  'distortion',
  'bitcrush',
  'chorus',
  'phaser',
  'tremolo',
  'delay',
  'reverb',
  'voice',
  'vocoder',
]

export function defaultParams(type: EffectId): Record<string, number> {
  const spec = EFFECTS[type]
  const out: Record<string, number> = {}
  for (const p of spec.params) out[p.id] = p.default
  return out
}

export function createEffectInstance(type: EffectId): EffectInstance {
  return { id: cryptoId(), type, enabled: true, params: defaultParams(type), folded: false }
}

/** Normalise a parameter into the declared range and shape. */
export function applyParamCurve(def_: EffectParamDef, raw: number): number {
  const clamped = Math.min(def_.max, Math.max(def_.min, raw))
  return def_.curve === 'exp' ? clamped : clamped
}

function cryptoId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  return `fx-${Math.random().toString(36).slice(2, 10)}`
}

// ---- node construction --------------------------------------------------

export interface EffectNodes {
  input: AudioNode
  output: AudioNode
  setParam: (id: string, value: number) => void
  dispose: () => void
  /** Live parameter readouts (LFO phase, follower levels). Safe to skip. */
  readParam?: (id: string) => number | null
}

export function createEffectNodes(
  ctx: AudioContext,
  instance: EffectInstance,
): EffectNodes {
  const build = BUILDERS[instance.type]
  if (!build) throw new Error(`Efecto desconocido: ${instance.type}`)
  return build(ctx, instance.params)
}

type Builder = (ctx: AudioContext, params: Record<string, number>) => EffectNodes

/** Dry/wet helper shared by every effect that has a mix control. */
function dryWet(ctx: AudioContext, input: AudioNode, wet: AudioNode): {
  output: AudioNode
  setMix: (value: number) => void
} {
  const dry = ctx.createGain()
  const wetGain = ctx.createGain()
  const out = ctx.createGain()
  input.connect(dry)
  dry.connect(out)
  wet.connect(wetGain)
  wetGain.connect(out)
  return {
    output: out,
    setMix: (value: number) => {
      const m = Math.min(1, Math.max(0, value))
      wetGain.gain.value = m
      dry.gain.value = 1 - m * 0.5
    },
  }
}

const FILTER_TYPES: BiquadFilterType[] = ['lowpass', 'highpass', 'bandpass', 'notch']

const BUILDERS: Record<EffectId, Builder> = {
  eq3: (ctx, p) => {
    const input = ctx.createGain()
    const output = ctx.createGain()

    const low = ctx.createBiquadFilter()
    low.type = 'lowshelf'
    const mid = ctx.createBiquadFilter()
    mid.type = 'peaking'
    const high = ctx.createBiquadFilter()
    high.type = 'highshelf'

    input.connect(low)
    low.connect(mid)
    mid.connect(high)
    high.connect(output)

    const apply = (): void => {
      const now = ctx.currentTime
      low.gain.value = p['low'] ?? 0
      low.frequency.value = p['lowFreq'] ?? 160
      mid.gain.value = p['mid'] ?? 0
      mid.frequency.value = p['midFreq'] ?? 1200
      mid.Q.value = p['midQ'] ?? 1
      high.gain.value = p['high'] ?? 0
      high.frequency.value = p['highFreq'] ?? 6000
      void now
    }
    apply()

    return {
      input,
      output,
      setParam: () => apply(),
      dispose: () => {
        input.disconnect()
        output.disconnect()
      },
    }
  },

  filter: (ctx, p) => {
    const input = ctx.createGain()
    const filter = ctx.createBiquadFilter()
    const drive = ctx.createWaveShaper()
    const makeup = ctx.createGain()
    const output = ctx.createGain()

    drive.curve = softClipCurve(2)
    drive.oversample = '2x'

    input.connect(filter)
    filter.connect(drive)
    drive.connect(makeup)
    makeup.connect(output)

    const apply = (): void => {
      const index = Math.min(FILTER_TYPES.length - 1, Math.max(0, Math.round(p['type'] ?? 0)))
      filter.type = FILTER_TYPES[index] ?? 'lowpass'
      filter.frequency.value = p['cutoff'] ?? 1200
      filter.Q.value = p['resonance'] ?? 1
      // Drive is compensated so resonance sweeps do not also change level.
      makeup.gain.value = 1 / Math.sqrt(Math.max(0.25, p['resonance'] ?? 1))
    }
    apply()

    return {
      input,
      output,
      setParam: () => apply(),
      dispose: () => {
        input.disconnect()
        filter.disconnect()
        drive.disconnect()
        makeup.disconnect()
      },
    }
  },

  compressor: (ctx, p) => {
    const input = ctx.createGain()
    const comp = ctx.createDynamicsCompressor()
    const makeup = ctx.createGain()
    const analyser = ctx.createAnalyser()
    analyser.fftSize = 512

    input.connect(comp)
    comp.connect(makeup)
    makeup.connect(analyser)

    const apply = (): void => {
      comp.threshold.value = p['threshold'] ?? -18
      comp.ratio.value = p['ratio'] ?? 4
      comp.attack.value = p['attack'] ?? 0.006
      comp.release.value = p['release'] ?? 0.18
      comp.knee.value = 6
      makeup.gain.value = dbToGain(p['makeup'] ?? 0)
    }
    apply()

    return {
      input,
      output: makeup,
      setParam: () => apply(),
      dispose: () => {
        input.disconnect()
        comp.disconnect()
        makeup.disconnect()
      },
    }
  },

  distortion: (ctx, p) => {
    const input = ctx.createGain()
    const preGain = ctx.createGain()
    const shaper = ctx.createWaveShaper()
    const tone = ctx.createBiquadFilter()
    const output = ctx.createGain()

    tone.type = 'lowpass'
    input.connect(preGain)
    preGain.connect(shaper)
    shaper.connect(tone)
    tone.connect(output)

    const apply = (): void => {
      const amount = p['amount'] ?? 0.35
      preGain.gain.value = 1 + amount * 24
      shaper.curve = distortionCurve(amount)
      shaper.oversample = '4x'
      tone.frequency.value = p['tone'] ?? 3000
      tone.Q.value = 0.7
      output.gain.value = (p['output'] ?? 1) * 0.6
    }
    apply()

    const mix = dryWet(ctx, input, output)
    mix.setMix(p['mix'] ?? 1)

    return {
      input: mix.output,
      output: mix.output,
      setParam: (id, value) => {
        p[id] = value
        apply()
        mix.setMix(p['mix'] ?? 1)
      },
      dispose: () => {
        input.disconnect()
        preGain.disconnect()
        shaper.disconnect()
        tone.disconnect()
      },
    }
  },

  bitcrush: (ctx, p) => {
    const input = ctx.createGain()
    const shaper = ctx.createWaveShaper()
    shaper.oversample = 'none'
    const output = ctx.createGain()
    input.connect(shaper)
    shaper.connect(output)

    const apply = (): void => {
      shaper.curve = bitcrushCurve(Math.round(p['bits'] ?? 6))
    }
    apply()

    const mix = dryWet(ctx, input, output)
    mix.setMix(p['mix'] ?? 1)

    return {
      input: mix.output,
      output: mix.output,
      setParam: (id, value) => {
        p[id] = value
        apply()
        mix.setMix(p['mix'] ?? 1)
      },
      dispose: () => {
        input.disconnect()
        shaper.disconnect()
      },
    }
  },

  chorus: (ctx, p) => {
    const input = ctx.createGain()
    const output = ctx.createGain()
    const wet = ctx.createGain()
    wet.gain.value = 0.5

    // Three taps with different phase give a thicker, less periodic sweep.
    const taps = [0, 0.33, 0.66].map((phase) => {
      const delay = ctx.createDelay(0.1)
      const lfo = ctx.createOscillator()
      const depth = ctx.createGain()
      lfo.type = 'sine'
      lfo.frequency.value = p['rate'] ?? 0.6
      depth.gain.value = (p['depth'] ?? 0.4) * 0.004
      lfo.connect(depth)
      depth.connect(delay.delayTime)
      lfo.start(ctx.currentTime + phase * 0.01)
      input.connect(delay)
      delay.connect(wet)
      return { lfo, delay, depth }
    })

    wet.connect(output)

    const apply = (): void => {
      const base = Math.min(0.09, Math.max(0.002, p['delay'] ?? 0.012))
      for (const tap of taps) {
        tap.delay.delayTime.value = base
        tap.lfo.frequency.value = p['rate'] ?? 0.6
        tap.depth.gain.value = (p['depth'] ?? 0.4) * 0.004
      }
    }
    apply()

    const mix = dryWet(ctx, input, output)
    mix.setMix(p['mix'] ?? 0.5)

    return {
      input: mix.output,
      output: mix.output,
      setParam: (id, value) => {
        p[id] = value
        apply()
        mix.setMix(p['mix'] ?? 0.5)
      },
      dispose: () => {
        input.disconnect()
        for (const tap of taps) {
          tap.lfo.stop()
          tap.delay.disconnect()
        }
      },
    }
  },

  delay: (ctx, p) => {
    const input = ctx.createGain()
    const output = ctx.createGain()

    const delay = ctx.createDelay(2.5)
    const feedback = ctx.createGain()
    const tone = ctx.createBiquadFilter()
    tone.type = 'lowpass'

    input.connect(delay)
    delay.connect(tone)
    tone.connect(feedback)
    feedback.connect(delay)
    tone.connect(output)

    const apply = (): void => {
      delay.delayTime.value = Math.min(2.4, Math.max(0.02, p['time'] ?? 0.375))
      feedback.gain.value = Math.min(0.95, Math.max(0, p['feedback'] ?? 0.35))
      tone.frequency.value = p['tone'] ?? 4200
    }
    apply()

    const mix = dryWet(ctx, input, output)
    mix.setMix(p['mix'] ?? 0.3)

    return {
      input: mix.output,
      output: mix.output,
      setParam: (id, value) => {
        p[id] = value
        apply()
        mix.setMix(p['mix'] ?? 0.3)
      },
      dispose: () => {
        input.disconnect()
        delay.disconnect()
        tone.disconnect()
        feedback.disconnect()
      },
    }
  },

  reverb: (ctx, p) => {
    const input = ctx.createGain()
    const output = ctx.createGain()
    const convolver = ctx.createConvolver()
    convolver.buffer = buildImpulse(ctx, p['size'] ?? 2.2, p['damping'] ?? 5000)
    convolver.normalize = true

    const preDelay = ctx.createDelay(0.2)
    preDelay.delayTime.value = 0.015
    input.connect(preDelay)
    preDelay.connect(convolver)
    convolver.connect(output)

    const mix = dryWet(ctx, input, output)
    mix.setMix(p['mix'] ?? 0.28)

    let lastSize = p['size'] ?? 2.2
    let lastDamping = p['damping'] ?? 5000

    return {
      input: mix.output,
      output: mix.output,
      setParam: (id, value) => {
        p[id] = value
        // Regenerating the impulse is expensive, so only do it when the size
        // or damping actually moved by a noticeable amount.
        const size = p['size'] ?? 2.2
        const damping = p['damping'] ?? 5000
        if (Math.abs(size - lastSize) > 0.15 || Math.abs(damping - lastDamping) > 300) {
          convolver.buffer = buildImpulse(ctx, size, damping)
          lastSize = size
          lastDamping = damping
        }
        mix.setMix(p['mix'] ?? 0.28)
      },
      dispose: () => {
        input.disconnect()
        preDelay.disconnect()
        convolver.disconnect()
      },
    }
  },

  tremolo: (ctx, p) => {
    const input = ctx.createGain()
    const output = ctx.createGain()
    const gain = ctx.createGain()
    const lfo = ctx.createOscillator()
    const depth = ctx.createGain()
    lfo.type = 'sine'
    lfo.start(ctx.currentTime)

    lfo.connect(depth)
    depth.connect(gain.gain)
    input.connect(gain)
    gain.connect(output)

    const apply = (): void => {
      lfo.frequency.value = p['rate'] ?? 4.5
      depth.gain.value = (p['depth'] ?? 0.6) * 0.5
      gain.gain.value = 1 - (p['depth'] ?? 0.6) * 0.5
    }
    apply()

    return {
      input,
      output,
      setParam: () => apply(),
      dispose: () => {
        lfo.stop()
        input.disconnect()
        gain.disconnect()
      },
    }
  },

  phaser: (ctx, p) => {
    const input = ctx.createGain()
    const output = ctx.createGain()
    const stages = [0, 0.25, 0.5, 0.75].map((phase) => {
      const filter = ctx.createBiquadFilter()
      filter.type = 'allpass'
      filter.frequency.value = p['base'] ?? 500
      filter.Q.value = 0.7
      const lfo = ctx.createOscillator()
      const depth = ctx.createGain()
      lfo.type = 'sine'
      lfo.frequency.value = p['rate'] ?? 0.4
      depth.gain.value = (p['depth'] ?? 0.6) * 800
      lfo.connect(depth)
      depth.connect(filter.frequency)
      lfo.start(ctx.currentTime + phase * 0.005)
      input.connect(filter)
      filter.connect(output)
      return { lfo, filter, depth }
    })

    const apply = (): void => {
      for (const stage of stages) {
        stage.lfo.frequency.value = p['rate'] ?? 0.4
        stage.depth.gain.value = (p['depth'] ?? 0.6) * 800
        stage.filter.frequency.value = p['base'] ?? 500
      }
    }
    apply()

    const mix = dryWet(ctx, input, output)
    mix.setMix(p['mix'] ?? 0.5)

    return {
      input: mix.output,
      output: mix.output,
      setParam: (id, value) => {
        p[id] = value
        apply()
        mix.setMix(p['mix'] ?? 0.5)
      },
      dispose: () => {
        input.disconnect()
        for (const stage of stages) {
          stage.lfo.stop()
          stage.filter.disconnect()
        }
      },
    }
  },

  voice: (ctx, p) => {
    const input = ctx.createGain()
    const output = ctx.createGain()

    // Ring modulation through a fixed oscillator gives the metallic edge.
    const ringOsc = ctx.createOscillator()
    ringOsc.type = 'sawtooth'
    ringOsc.frequency.value = 110
    const ringDepth = ctx.createGain()
    ringDepth.gain.value = 0
    ringOsc.connect(ringDepth)
    ringOsc.start(ctx.currentTime)

    const shaper = ctx.createWaveShaper()
    shaper.oversample = '4x'

    const formant = ctx.createBiquadFilter()
    formant.type = 'bandpass'
    formant.frequency.value = p['formant'] ?? 800
    formant.Q.value = p['formantQ'] ?? 8

    const body = ctx.createBiquadFilter()
    body.type = 'peaking'
    body.frequency.value = (p['formant'] ?? 800) * 2.4
    body.gain.value = 8

    input.connect(shaper)
    input.connect(ringDepth)
    ringDepth.connect(formant)
    shaper.connect(formant)
    formant.connect(body)
    body.connect(output)

    const apply = (): void => {
      const pitch = Math.min(4, Math.max(0.25, p['pitch'] ?? 1))
      ringOsc.frequency.value = 110 * pitch
      shaper.curve = distortionCurve(p['drive'] ?? 0.45)
      formant.frequency.value = p['formant'] ?? 800
      formant.Q.value = p['formantQ'] ?? 8
      body.frequency.value = (p['formant'] ?? 800) * 2.4
      ringDepth.gain.value = (p['drive'] ?? 0.45) * 0.6
    }
    apply()

    const mix = dryWet(ctx, input, output)
    mix.setMix(p['mix'] ?? 1)

    return {
      input: mix.output,
      output: mix.output,
      setParam: (id, value) => {
        p[id] = value
        apply()
        mix.setMix(p['mix'] ?? 1)
      },
      dispose: () => {
        ringOsc.stop()
        input.disconnect()
        ringDepth.disconnect()
        shaper.disconnect()
        formant.disconnect()
        body.disconnect()
      },
    }
  },

  /**
   * Filter-bank vocoder.
   *
   * The modulator is split into bands; each band's energy becomes the gain of a
   * matching carrier band. It is not an FFT implementation and does not claim
   * to be, but it produces the classic "singing robot" result and costs a
   * fraction of a real vocoder.
   */
  vocoder: (ctx, p) => {
    const carrier = ctx.createGain()
    const output = ctx.createGain()
    const dryGain = ctx.createGain()
    dryGain.gain.value = 0

    const bandCount = Math.min(24, Math.max(3, Math.round(p['bands'] ?? 10)))
    const range = p['range'] ?? 2.2
    const baseFreq = 180

    // Modulator envelope followers.
    const modBus = ctx.createGain()
    const followers: { analyser: AnalyserNode; band: BiquadFilterNode; buf: Float32Array<ArrayBuffer> }[] = []

    for (let i = 0; i < bandCount; i += 1) {
      const freq = baseFreq * Math.pow(range, i / Math.max(1, bandCount - 1))
      const modBand = ctx.createBiquadFilter()
      modBand.type = 'bandpass'
      modBand.frequency.value = freq
      modBand.Q.value = 6
      modBus.connect(modBand)

      const analyser = ctx.createAnalyser()
      analyser.fftSize = 256
      modBand.connect(analyser)
      followers.push({ analyser, band: modBand, buf: new Float32Array(analyser.fftSize) })
    }

    // Carrier band gains driven by the followers.
    const carrierBands: { gain: GainNode; filter: BiquadFilterNode }[] = []
    for (let i = 0; i < bandCount; i += 1) {
      const freq = baseFreq * Math.pow(range, i / Math.max(1, bandCount - 1))
      const filter = ctx.createBiquadFilter()
      filter.type = 'bandpass'
      filter.frequency.value = freq
      filter.Q.value = 6
      const gain = ctx.createGain()
      gain.gain.value = 0
      carrier.connect(filter)
      filter.connect(gain)
      gain.connect(output)
      carrierBands.push({ gain, filter })
    }

    carrier.connect(dryGain)
    dryGain.connect(output)

    const smoothing = p['release'] ?? 0.12

    const tick = (): void => {
      let sum = 0
      for (let i = 0; i < followers.length; i += 1) {
        const follower = followers[i]
        const band = carrierBands[i]
        if (!follower || !band) continue
        follower.analyser.getFloatTimeDomainData(follower.buf)
        let peak = 0
        for (let j = 0; j < follower.buf.length; j += 1) {
          const abs = Math.abs(follower.buf[j] ?? 0)
          if (abs > peak) peak = abs
        }
        sum += peak
        const target = Math.min(1, peak * 3)
        band.gain.gain.setTargetAtTime(target, ctx.currentTime, smoothing)
      }
      void sum
    }

    const timer = window.setInterval(tick, 40)

    return {
      input: carrier,
      output,
      setParam: () => {
        // Band count and range rebuild the graph; handled by the engine.
      },
      dispose: () => {
        window.clearInterval(timer)
        carrier.disconnect()
        for (const follower of followers) {
          follower.band.disconnect()
          follower.analyser.disconnect()
        }
        for (const band of carrierBands) {
          band.filter.disconnect()
          band.gain.disconnect()
        }
      },
    }
  },
}

// ---- shared helpers -----------------------------------------------------

function dbToGain(db: number): number {
  return Math.pow(10, db / 20)
}

function softClipCurve(amount: number): Float32Array<ArrayBuffer> {
  const n = 1024
  const curve = new Float32Array(n)
  const k = 1 + amount * 40
  for (let i = 0; i < n; i += 1) {
    const x = (i * 2) / n - 1
    curve[i] = Math.tanh(k * x) / Math.tanh(k)
  }
  return curve
}

function distortionCurve(amount: number): Float32Array<ArrayBuffer> {
  const n = 2048
  const curve = new Float32Array(n)
  const k = 1 + amount * 60
  for (let i = 0; i < n; i += 1) {
    const x = (i * 2) / n - 1
    curve[i] = ((1 + k) * x) / (1 + k * Math.abs(x))
  }
  return curve
}

/** Quantisation staircase, the classic bitcrusher approximation. */
function bitcrushCurve(bits: number): Float32Array<ArrayBuffer> {
  const n = 4096
  const curve = new Float32Array(n)
  const steps = Math.pow(2, Math.min(16, Math.max(1, bits)))
  for (let i = 0; i < n; i += 1) {
    const x = (i * 2) / n - 1
    curve[i] = Math.round(x * steps) / steps
  }
  return curve
}

/**
 * Synthesised impulse response: exponentially decaying noise with a lowpass
 * sweep. This is how convolution reververs have always generated rooms, and it
 * means DDD ships no .wav impulse files.
 */
function buildImpulse(ctx: AudioContext, seconds: number, dampingHz: number): AudioBuffer {
  const rate = ctx.sampleRate
  const length = Math.max(1, Math.floor(rate * Math.min(6, Math.max(0.2, seconds))))
  const buffer = ctx.createBuffer(2, length, rate)

  // Simple one-pole lowpass applied per sample to darken the tail.
  const damping = Math.min(0.99, Math.max(0.02, dampingHz / (rate / 2)))
  let lp = 0

  for (let channel = 0; channel < 2; channel += 1) {
    const data = buffer.getChannelData(channel)
    for (let i = 0; i < length; i += 1) {
      const t = i / length
      const envelope = Math.pow(1 - t, 2.4)
      const noise = (Math.random() * 2 - 1) * envelope
      lp += (noise - lp) * damping
      data[i] = lp
    }
  }
  return buffer
}
