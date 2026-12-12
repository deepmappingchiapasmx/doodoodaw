/**
 * Editor for the oscillator instrument.
 *
 * The component only edits the patch. The engine builds the sound.
 */

import { cloneOscPatch, OSC_PRESETS } from '../core/audio/oscillator'
import { OSC_WAVES, type OscPatch, type OscWave, type OscillatorPart } from '../core/types'

const WAVE_LABELS: Record<OscWave, string> = {
  sine: 'Seno',
  triangle: 'Triángulo',
  sawtooth: 'Sierra',
  square: 'Cuadrada',
}

interface OscPanelProps {
  patch: OscPatch
  onChange: (patch: OscPatch) => void
  onAudition: () => void
}

export function OscPanel({ patch, onChange, onAudition }: OscPanelProps) {
  const setPart = (index: number, next: OscillatorPart): void => {
    const oscillators = patch.oscillators.map((part, i) => (i === index ? next : part)) as OscPatch['oscillators']
    onChange({ ...patch, oscillators })
  }

  return (
    <div className="osc">
      <div className="osc__bar">
        <span className="osc__title">Osciladores</span>
        {OSC_PRESETS.map((preset) => (
          <button
            key={preset.id}
            type="button"
            className="osc__preset"
            onClick={() => onChange(cloneOscPatch(preset.patch))}
          >
            {preset.label}
          </button>
        ))}
        <button type="button" className="osc__audition" onClick={onAudition}>
          Probar nota
        </button>
      </div>

      <div className="osc__oscillators">
        {patch.oscillators.map((part, index) => (
          <div key={index} className={`osc__osc${part.on ? ' is-on' : ''}`}>
            <button
              type="button"
              className={`osc__power${part.on ? ' is-on' : ''}`}
              aria-pressed={part.on}
              aria-label={`Oscilador ${index + 1} ${part.on ? 'encendido' : 'apagado'}`}
              onClick={() => setPart(index, { ...part, on: !part.on })}
            >
              {index + 1}
            </button>
            <label className="osc__field osc__field--wave">
              <span>Onda</span>
              <select
                value={part.wave}
                onChange={(e) => setPart(index, { ...part, wave: e.target.value as OscWave })}
                aria-label={`Onda del oscilador ${index + 1}`}
              >
                {OSC_WAVES.map((wave) => (
                  <option key={wave} value={wave}>
                    {WAVE_LABELS[wave]}
                  </option>
                ))}
              </select>
            </label>
            <Slider
              label="Octava"
              min={-2}
              max={2}
              step={1}
              value={part.octave}
              onChange={(octave) => setPart(index, { ...part, octave })}
            />
            <Slider
              label="Cents"
              min={-100}
              max={100}
              step={1}
              value={part.detune}
              onChange={(detune) => setPart(index, { ...part, detune })}
            />
            <Slider
              label="Nivel"
              min={0}
              max={1}
              step={0.01}
              value={part.level}
              onChange={(level) => setPart(index, { ...part, level })}
            />
          </div>
        ))}
      </div>

      <div className="osc__globals">
        <Slider label="FM" min={0} max={1} step={0.01} value={patch.fm} onChange={(fm) => onChange({ ...patch, fm })} />
        <Slider
          label="Corte"
          min={40}
          max={8000}
          step={1}
          value={patch.cutoff}
          unit="Hz"
          onChange={(cutoff) => onChange({ ...patch, cutoff })}
        />
        <Slider
          label="Resonancia"
          min={0.1}
          max={18}
          step={0.1}
          value={patch.resonance}
          onChange={(resonance) => onChange({ ...patch, resonance })}
        />
        <Slider
          label="Env. filtro"
          min={0}
          max={1}
          step={0.01}
          value={patch.filterEnv}
          onChange={(filterEnv) => onChange({ ...patch, filterEnv })}
        />
        <Slider
          label="Ataque"
          min={0.001}
          max={2}
          step={0.001}
          value={patch.attack}
          unit="s"
          onChange={(attack) => onChange({ ...patch, attack })}
        />
        <Slider
          label="Caída"
          min={0.01}
          max={2}
          step={0.01}
          value={patch.decay}
          unit="s"
          onChange={(decay) => onChange({ ...patch, decay })}
        />
        <Slider
          label="Sostenido"
          min={0}
          max={1}
          step={0.01}
          value={patch.sustain}
          onChange={(sustain) => onChange({ ...patch, sustain })}
        />
        <Slider
          label="Relajación"
          min={0.01}
          max={3}
          step={0.01}
          value={patch.release}
          unit="s"
          onChange={(release) => onChange({ ...patch, release })}
        />
      </div>
      <p className="osc__hint">
        El oscilador 2 desafina al 1 cuando FM sube. La nota sigue la tónica y la octava de la barra de escala.
        En el secuenciador, Mayús+clic cambia el grado.
      </p>
    </div>
  )
}

function Slider({
  label,
  min,
  max,
  step,
  value,
  unit,
  onChange,
}: {
  label: string
  min: number
  max: number
  step: number
  value: number
  unit?: string
  onChange: (value: number) => void
}) {
  const shown = step >= 1 ? String(Math.round(value)) : value.toFixed(step < 0.01 ? 3 : 2)
  return (
    <label className="osc__field">
      <span>
        {label} <strong>{shown}{unit ? ` ${unit}` : ''}</strong>
      </span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
      />
    </label>
  )
}
