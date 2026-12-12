/**
 * Pads View — the performance surface.
 *
 * A fixed grid (4x4 up to 16x4) where every pad fires one clip. Click to play,
 * Shift+click to assign the clip currently selected in another view.
 *
 * A pad bank you have to configure before using is a pad bank you never use, so
 * sizing is a preset rather than something to set up per session.
 */

import { useState } from 'react'
import type { DddEngine } from '../core/engine/Engine'
import {
  PAD_PRESETS,
  findClip,
  type ClipLocation,
  type PadMapping,
  type PadPreset,
  type Project,
} from '../core/types'

interface PadsViewProps {
  project: Project
  engine: DddEngine
  /** Clip that Shift+click will assign. Set from Session or Arrangement view. */
  activeClip: ClipLocation | null
  onAssign: (padId: string, source: ClipLocation) => void
  onPresetChange: (preset: PadPreset) => void
  recording: boolean
  recordedSeconds: number
  onToggleRecord: () => void
}

const PRESET_ORDER: PadPreset[] = ['4x4', '8x4', '8x8', '16x4']

export function PadsView({
  project,
  engine,
  activeClip,
  onAssign,
  onPresetChange,
  recording,
  recordedSeconds,
  onToggleRecord,
}: PadsViewProps) {
  const [litPads, setLitPads] = useState<Record<string, boolean>>({})
  const { pads, rows, cols } = project.pads

  const fire = (pad: PadMapping): void => {
    if (!pad.clipId || !pad.trackId) return
    const located = findClip(project, pad.clipId)
    if (!located) return
    const handle = engine.triggerClip(pad.trackId, located.clip)
    setLitPads((prev) => ({ ...prev, [pad.id]: true }))
    // The prototype has no reliable duration callback, so clear on a timer
    // matched to the clip length.
    const ms = Math.max(120, (located.clip.lengthBeats * 60_000) / project.bpm)
    window.setTimeout(() => {
      engine.stopTrigger(handle)
      setLitPads((prev) => ({ ...prev, [pad.id]: false }))
    }, ms)
  }

  const handlePadClick = (pad: PadMapping, event: React.MouseEvent): void => {
    if (event.shiftKey) {
      if (activeClip) onAssign(pad.id, activeClip)
      return
    }
    fire(pad)
  }

  const assigned = pads.filter((p) => p.clipId !== null).length

  return (
    <div className="pads">
      <div className="pads__toolbar">
        <span className="pads__toolbarLabel">Pads</span>
        <div className="pads__presets">
          {PRESET_ORDER.map((preset) => {
            const { rows: r, cols: c } = PAD_PRESETS[preset]
            const isActive = r === rows && c === cols
            return (
              <button
                key={preset}
                type="button"
                className={`btn${isActive ? ' btn--primary' : ''}`}
                onClick={() => onPresetChange(preset)}
                title={`Rejilla de ${c} columnas por ${r} filas`}
              >
                {c}×{r}
              </button>
            )
          })}
        </div>
        <span className="pads__count">
          {assigned}/{pads.length} asignados
        </span>
        <span className="transport__spacer" />
        <button
          type="button"
          className={`rec${recording ? ' is-recording' : ''}`}
          onClick={onToggleRecord}
          title={
            recording
              ? 'Detener la grabación. El loop se recorta a la barra musical más cercana.'
              : 'Grabar la salida completa. Al parar, el loop se asigna al primer pad libre.'
          }
        >
          <span className="rec__dot" />
          {recording ? formatElapsed(recordedSeconds) : 'REC'}
        </button>
        <span className="pads__hint">
          {activeClip
            ? `Mayús+clic asigna "${activeClip.clip.name}"`
            : 'Selecciona un clip en Session o Arrangement para poder asignarlo'}
        </span>
      </div>

      <div className="pads__stage">
        <div
          className="pads__grid"
          style={{
            gridTemplateColumns: `repeat(${cols}, 1fr)`,
            gridTemplateRows: `repeat(${rows}, 1fr)`,
          }}
        >
          {pads.map((pad, index) => {
            const located = pad.clipId ? findClip(project, pad.clipId) : null
            const isLit = litPads[pad.id] === true
            const isSelected = activeClip !== null && pad.clipId === activeClip.clip.id
            return (
              <button
                key={pad.id}
                type="button"
                className={`pad${isLit ? ' is-lit' : ''}${isSelected ? ' is-selected' : ''}${located ? ' is-filled' : ''}`}
                style={{ background: located ? located.clip.color : undefined }}
                onClick={(e) => handlePadClick(pad, e)}
                title={
                  located
                    ? `${located.clip.name} — clic para disparar, Mayús+clic para reasignar`
                    : 'Pad vacío — Mayús+clic para asignar el clip seleccionado'
                }
                aria-label={`Pad ${index + 1}${located ? `: ${located.clip.name}` : ', vacío'}`}
              >
                <span className="pad__index">{index + 1}</span>
                {located ? <span className="pad__name">{located.clip.name}</span> : null}
              </button>
            )
          })}
        </div>
      </div>
    </div>
  )
}

function formatElapsed(seconds: number): string {
  const s = Math.max(0, seconds)
  const mins = Math.floor(s / 60)
  const rest = Math.floor(s % 60)
  return `${mins}:${rest.toString().padStart(2, '0')}`
}