/**
 * Voice Pad — deform your own voice live.
 *
 * The microphone is routed into a dedicated track, so it passes through that
 * track's whole insert chain. The pads are presets for the voice chain: hold a
 * pad to engage its deformation, let go to return to the dry signal.
 *
 * Honest limitation: the Web Audio input path has browser latency, so singing
 * through this in time is hard. It is a sound-design and scratch-vocal tool,
 * not a live vocal processor. Phase 2 replaces it with a native input.
 */

import { EFFECTS } from '../core/audio/effects'
import type { DddEngine } from '../core/engine/Engine'
import type { EffectId, Project, TrackId } from '../core/types'

interface VoicePadProps {
  project: Project
  engine: DddEngine
  /** Track the microphone is routed into. */
  trackId: TrackId | null
  micOpen: boolean
  micError: string | null
  onSelectTrack: (trackId: TrackId) => void
  onToggleMic: () => void
  /** Apply a pad's effect chain to the mic track. */
  onApplyPreset: (name: string, effects: { type: EffectId; params: Record<string, number> }[]) => void
  onClearChain: () => void
  activePad: string | null
}

interface VoicePreset {
  id: string
  name: string
  color: string
  hint: string
  effects: { type: EffectId; params: Record<string, number> }[]
}

/**
 * Presets are ordered from dry to extreme, so the grid reads left to right as
 * "how much do I dare". Values are tuned, not copied from any product.
 */
const PRESETS: VoicePreset[] = [
  {
    id: 'clean',
    name: 'Limpia',
    color: '#68c8a8',
    hint: 'Solo ecualización suave, sin deformación',
    effects: [{ type: 'eq3', params: { low: -2, mid: 1, high: 2 } }],
  },
  {
    id: 'radio',
    name: 'Radio',
    color: '#e8b96a',
    hint: 'Banda estrecha, telephone',
    effects: [
      { type: 'eq3', params: { low: -12, mid: 8, high: -14 } },
      { type: 'compressor', params: { threshold: -26, ratio: 8 } },
    ],
  },
  {
    id: 'robot',
    name: 'Robot',
    color: '#6aa8e8',
    hint: 'Deformador de voz: tono y formante',
    effects: [{ type: 'voice', params: { pitch: 1, drive: 0.5, formant: 900, formantQ: 10, mix: 1 } }],
  },
  {
    id: 'chipmunk',
    name: 'Roedor',
    color: '#a86ae8',
    hint: 'Tono arriba, formante alto',
    effects: [{ type: 'voice', params: { pitch: 3, drive: 0.35, formant: 1600, formantQ: 12, mix: 1 } }],
  },
  {
    id: 'deep',
    name: 'Grave',
    color: '#e8836a',
    hint: 'Tono abajo, formante grave',
    effects: [{ type: 'voice', params: { pitch: 0.5, drive: 0.45, formant: 420, formantQ: 9, mix: 1 } }],
  },
  {
    id: 'drone',
    name: 'Zumbido',
    color: '#68a8c8',
    hint: 'Voz + delay con realimentación',
    effects: [
      { type: 'voice', params: { pitch: 0.75, drive: 0.5, formant: 700, formantQ: 11, mix: 1 } },
      { type: 'delay', params: { time: 0.28, feedback: 0.6, mix: 0.45 } },
    ],
  },
  {
    id: 'chorus',
    name: 'Coro',
    color: '#c86ac0',
    hint: 'Voz + chorus',
    effects: [
      { type: 'voice', params: { pitch: 1, drive: 0.25, formant: 850, formantQ: 8, mix: 1 } },
      { type: 'chorus', params: { rate: 0.8, depth: 0.6, mix: 0.6 } },
    ],
  },
  {
    id: 'destroy',
    name: 'Destruido',
    color: '#e86a6a',
    hint: 'Todo a tope: deformador + bitcrusher + delay',
    effects: [
      { type: 'voice', params: { pitch: 2, drive: 0.8, formant: 1200, formantQ: 14, mix: 1 } },
      { type: 'bitcrush', params: { bits: 4, rate: 9000, mix: 1 } },
      { type: 'delay', params: { time: 0.18, feedback: 0.5, mix: 0.4 } },
    ],
  },
]

export function VoicePad({
  project,
  trackId,
  micOpen,
  micError,
  onSelectTrack,
  onToggleMic,
  onApplyPreset,
  onClearChain,
  activePad,
}: VoicePadProps) {
  const track = project.tracks.find((t) => t.id === trackId) ?? null

  return (
    <div className="vpad">
      <div className="vpad__bar">
        <button
          type="button"
          className={`rec${micOpen ? ' is-recording' : ''}`}
          onClick={onToggleMic}
          title={micOpen ? 'Cerrar el micrófono' : 'Abrir el micrófono'}
        >
          <span className="rec__dot" />
          {micOpen ? 'MIC ON' : 'Abrir micro'}
        </button>

        <label className="vpad__label" htmlFor="vpad-track">
          Pista de voz:
        </label>
        <select
          id="vpad-track"
          className="vpad__select"
          value={trackId ?? ''}
          onChange={(e) => onSelectTrack(e.target.value)}
        >
          {project.tracks.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
        </select>

        <button type="button" className="btn" onClick={onClearChain} disabled={!track || track.devices.length === 0}>
          Quitar efectos
        </button>

        <span className="transport__spacer" />
        {track ? (
          <span className="vpad__chain">
            cadena: {track.devices.length === 0 ? 'ninguno' : track.devices.map((d) => EFFECTS[d.type].name).join(' → ')}
          </span>
        ) : null}
      </div>

      {micError ? <p className="vpad__error">{micError}</p> : null}

      {!micOpen ? (
        <p className="vpad__notice">
          El micrófono está apagado. Al abrirlo el navegador pedirá permiso. La
          señal entra por la pista elegida y pasa por sus efectos.
        </p>
      ) : null}

      <div className="vpad__stage">
        <div className="vpad__grid">
          {PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              className={`vpadBtn${activePad === preset.id ? ' is-active' : ''}${micOpen ? '' : ' is-disabled'}`}
              style={{ borderColor: preset.color }}
              onPointerDown={() => {
                if (!micOpen) return
                onApplyPreset(preset.name, preset.effects)
              }}
              title={preset.hint}
              disabled={!micOpen}
            >
              <span className="vpadBtn__glow" style={{ background: preset.color }} />
              <span className="vpadBtn__name">{preset.name}</span>
              <span className="vpadBtn__hint">{preset.hint}</span>
            </button>
          ))}
        </div>
      </div>

      <p className="vpad__limit">
        Aviso honesto: la entrada del navegador tiene latencia alta. Sirve para
        buscar sonidos y probar voces, no para cantar encima en directo. Eso
        llega con el motor nativo.
      </p>
    </div>
  )
}