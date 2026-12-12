/**
 * Track header: identity plus the mixer strip.
 *
 * In Session View this is the top of a track column: colour, name,
 * mute/solo/arm, volume, pan and a level meter.
 */

import { useRef, type CSSProperties } from 'react'
import type { DddEngine } from '../core/engine/Engine'
import type { Track, TrackId } from '../core/types'
import { useTrackMeter } from './useTrackMeter'

/** Unity gain sits at 100%. Anything above is headroom. */
export const MAX_VOLUME = 1.4

interface TrackHeaderProps {
  track: Track
  engine: DddEngine
  isRowSoloActive: boolean
  onRename: (trackId: TrackId, name: string) => void
  onVolume: (trackId: TrackId, value: number) => void
  onPan: (trackId: TrackId, value: number) => void
  onToggle: (trackId: TrackId, key: 'muted' | 'solo' | 'armed') => void
  onOpenRack: (trackId: TrackId) => void
  onDelete: (trackId: TrackId) => void
  onSelect?: (trackId: TrackId) => void
  rackOpen: boolean
  selected?: boolean
  style?: CSSProperties
}

export function TrackHeader({
  track,
  engine,
  isRowSoloActive,
  onRename,
  onVolume,
  onPan,
  onToggle,
  onOpenRack,
  onDelete,
  onSelect,
  rackOpen,
  selected = false,
  style,
}: TrackHeaderProps) {
  const meterRef = useRef<HTMLDivElement>(null)
  useTrackMeter(engine, track.id, meterRef)

  const { mixer } = track

  const ratioFromEvent = (
    event: React.PointerEvent<HTMLDivElement>,
    min: number,
    max: number,
  ): number => {
    const rect = event.currentTarget.getBoundingClientRect()
    if (rect.width === 0) return min
    const ratio = (event.clientX - rect.left) / rect.width
    return min + clamp(ratio, 0, 1) * (max - min)
  }

  const handleFaderPointer = (event: React.PointerEvent<HTMLDivElement>): void => {
    event.currentTarget.setPointerCapture(event.pointerId)
    onVolume(track.id, ratioFromEvent(event, 0, MAX_VOLUME))
  }

  const handleFaderMove = (event: React.PointerEvent<HTMLDivElement>): void => {
    if (!event.currentTarget.hasPointerCapture(event.pointerId)) return
    onVolume(track.id, ratioFromEvent(event, 0, MAX_VOLUME))
  }

  const handlePanPointer = (event: React.PointerEvent<HTMLDivElement>): void => {
    event.currentTarget.setPointerCapture(event.pointerId)
    onPan(track.id, ratioFromEvent(event, -1, 1))
  }

  const handlePanMove = (event: React.PointerEvent<HTMLDivElement>): void => {
    if (!event.currentTarget.hasPointerCapture(event.pointerId)) return
    onPan(track.id, ratioFromEvent(event, -1, 1))
  }

  const volumePercent = (mixer.volume / MAX_VOLUME) * 100
  const unityPercent = (1 / MAX_VOLUME) * 100
  const panPercent = ((mixer.pan + 1) / 2) * 100

  const isSoloActive = mixer.solo || (isRowSoloActive && !mixer.muted)

  return (
    <div
      className={`track track--col${selected ? ' is-selected' : ''}`}
      style={style}
      onClick={() => onSelect?.(track.id)}
    >
      <div className="track__top">
        <span className="track__swatch" style={{ background: track.color }} />
        <input
          className="track__name"
          value={track.name}
          spellCheck={false}
          onChange={(e) => onRename(track.id, e.target.value)}
          aria-label={`Nombre de la pista ${track.name}`}
        />
        <span className="track__type">{track.type}</span>
        <button
          type="button"
          className={`fxBtn${rackOpen ? ' is-open' : ''}${(track.devices ?? []).length > 0 ? ' has-fx' : ''}`}
          onClick={() => onOpenRack(track.id)}
          title={`Efectos de ${track.name}${(track.devices ?? []).length > 0 ? ` (${track.devices!.length})` : ''}`}
          aria-label={`Abrir efectos de ${track.name}`}
        >
          FX{(track.devices ?? []).length > 0 ? (track.devices ?? []).length : ''}
        </button>
        <button
          type="button"
          className="track__del"
          onClick={(event) => {
            event.stopPropagation()
            onDelete(track.id)
          }}
          title={`Eliminar la pista ${track.name}`}
          aria-label={`Eliminar la pista ${track.name}`}
        >
          ×
        </button>
      </div>

      <div className="track__mixer">
        <div className="track__toggles">
          <button
            type="button"
            className={`tgl${mixer.muted ? ' is-on--mute' : ''}`}
            onClick={() => onToggle(track.id, 'muted')}
            title="Mute"
            aria-pressed={mixer.muted}
          >
            M
          </button>
          <button
            type="button"
            className={`tgl${isSoloActive ? ' is-on--solo' : ''}`}
            onClick={() => onToggle(track.id, 'solo')}
            title="Solo"
            aria-pressed={mixer.solo}
          >
            S
          </button>
          <button
            type="button"
            className={`tgl${mixer.armed ? ' is-on--arm' : ''}`}
            onClick={() => onToggle(track.id, 'armed')}
            title="Armed (preparado para grabar)"
            aria-pressed={mixer.armed}
          >
            ●
          </button>
        </div>

        <div
          className="fader"
          onPointerDown={handleFaderPointer}
          onPointerMove={handleFaderMove}
          role="slider"
          tabIndex={0}
          aria-label={`Volumen de ${track.name}`}
          aria-valuemin={0}
          aria-valuemax={Math.round(MAX_VOLUME * 100)}
          aria-valuenow={Math.round(mixer.volume * 100)}
          title={`Volumen ${Math.round(mixer.volume * 100)}%`}
        >
          <div className="fader__fill" style={{ width: `${volumePercent}%` }} />
          <div className="fader__unity" style={{ left: `${unityPercent}%` }} />
        </div>

        <div
          className="pan"
          onPointerDown={handlePanPointer}
          onPointerMove={handlePanMove}
          role="slider"
          tabIndex={0}
          aria-label={`Pan de ${track.name}`}
          aria-valuemin={-100}
          aria-valuemax={100}
          aria-valuenow={Math.round(mixer.pan * 100)}
          title={`Pan ${panLabel(mixer.pan)}`}
        >
          <div className="pan__center" />
          <div className="pan__dot" style={{ left: `${panPercent}%` }} />
        </div>

        <div className="meter" title="Nivel de salida">
          <div ref={meterRef} className="meter__fill" style={{ height: '0%' }} />
        </div>
      </div>
    </div>
  )
}

function panLabel(pan: number): string {
  const pct = Math.round(Math.abs(pan) * 100)
  if (pct < 2) return 'centro'
  return `${pan < 0 ? 'izq' : 'der'} ${pct}`
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}