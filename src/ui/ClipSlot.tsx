/**
 * One cell of the Session View grid.
 *
 * A filled slot launches that clip. Clicking it again, or clicking an empty
 * slot, stops the track. The stop itself waits for the project grid.
 */

import { useRef, type CSSProperties, type DragEvent } from 'react'
import type { Clip, TrackId } from '../core/types'
import type { ClipPlaybackState } from '../core/engine/Engine'

interface ClipSlotProps {
  clip: Clip | null
  state: ClipPlaybackState
  beatsPerBar: number
  selected: boolean
  trackId: TrackId
  slotIndex: number
  /** Downsampled 0..1 peak envelope for audio clips, or null. */
  peaks: number[] | null
  onLaunch: () => void
  onStop: () => void
  /** Double-click an empty slot to create a one-bar clip. */
  onCreate: () => void
  /** Double-click a filled slot to bring it into the detail pane. */
  onEdit: () => void
  onMoveClip: (fromTrackId: TrackId, fromSlot: number, toTrackId: TrackId, toSlot: number) => void
  onCopyClip: (fromTrackId: TrackId, fromSlot: number, toTrackId: TrackId, toSlot: number) => void
  style?: CSSProperties
}

const DRAG_TYPE = 'application/x-ddd-slot'

export function ClipSlot({
  clip,
  state,
  beatsPerBar,
  selected,
  trackId,
  slotIndex,
  peaks,
  onLaunch,
  onStop,
  onCreate,
  onEdit,
  onMoveClip,
  onCopyClip,
  style,
}: ClipSlotProps) {
  const isPlaying = state === 'playing'
  const isTriggered = state === 'triggered'
  const dragged = useRef(false)

  const handleClick = (): void => {
    if (dragged.current) {
      dragged.current = false
      return
    }
    if (!clip || isPlaying || isTriggered) onStop()
    else onLaunch()
  }

  const handleDoubleClick = (): void => {
    if (clip) onEdit()
    else onCreate()
  }

  const handleDragStart = (event: DragEvent<HTMLButtonElement>): void => {
    if (!clip) {
      event.preventDefault()
      return
    }
    dragged.current = true
    const payload = `${trackId}|${slotIndex}`
    event.dataTransfer.setData(DRAG_TYPE, payload)
    event.dataTransfer.setData('text/plain', payload)
    event.dataTransfer.effectAllowed = 'move'
  }

  const handleDrop = (event: DragEvent<HTMLDivElement>): void => {
    event.preventDefault()
    const raw = event.dataTransfer.getData(DRAG_TYPE) || event.dataTransfer.getData('text/plain')
    const [fromTrack, fromSlotRaw] = raw.split('|')
    const fromSlot = Number(fromSlotRaw)
    if (!fromTrack || !Number.isInteger(fromSlot)) return
    if (fromTrack === trackId && fromSlot === slotIndex) return
    if (event.altKey) onCopyClip(fromTrack, fromSlot, trackId, slotIndex)
    else onMoveClip(fromTrack, fromSlot, trackId, slotIndex)
  }

  if (!clip) {
    return (
      <div
        className="clip"
        style={style}
        onDragOver={(event) => event.preventDefault()}
        onDrop={handleDrop}
      >
        <button
          type="button"
          className="clip__inner"
          onClick={handleClick}
          onDoubleClick={handleDoubleClick}
          title="Ranura vacía — clic para parar la pista, doble clic para crear un clip"
          aria-label="Ranura vacía, parar la pista"
        >
          <span />
          <span className="clip__hint">■</span>
        </button>
      </div>
    )
  }

  const action = isPlaying ? 'parar' : isTriggered ? 'cancelar' : 'reproducir'

  return (
    <div
      className="clip"
      style={style}
      onDragOver={(event) => event.preventDefault()}
      onDrop={handleDrop}
    >
      <button
        type="button"
        draggable
        className={`clip__inner is-filled${isPlaying ? ' is-playing' : ''}${isTriggered ? ' is-triggered' : ''}${selected ? ' is-selected' : ''}`}
        style={{ background: clip.color }}
        onClick={handleClick}
        onDoubleClick={handleDoubleClick}
        onDragStart={handleDragStart}
        title={`${clip.name} — pulsa para ${action}. Arrastra para mover, Alt+arrastra para copiar, Supr para quitar.`}
        aria-label={`${clip.name}${isPlaying ? ', reproduciendo' : isTriggered ? ', esperando la rejilla' : ''}`}
      >
        {peaks && peaks.length > 0 ? <Waveform peaks={peaks} /> : null}
        <span className="clip__name">{clip.name}</span>
        <span className="clip__meta">
          {formatBars(clip.lengthBeats, beatsPerBar)} · {describeVoice(clip)}
        </span>
      </button>
    </div>
  )
}

export function formatBars(lengthBeats: number, beatsPerBar: number): string {
  const bars = lengthBeats / Math.max(1, beatsPerBar)
  if (Math.abs(bars - Math.round(bars)) < 0.05) {
    const whole = Math.max(0, Math.round(bars))
    return whole === 1 ? '1 compás' : `${whole} compases`
  }
  return `${bars.toFixed(1)} compases`
}

function describeVoice(clip: Clip): string {
  if (clip.content.kind === 'audio') return 'audio'
  if (clip.content.kind === 'osc') return 'osciladores'
  if (clip.content.kind !== 'synth') return 'desconocido'
  return clip.content.voice
}

/** A tiny mirrored-peak waveform shown behind an audio clip's text. */
function Waveform({ peaks }: { peaks: number[] }) {
  const COUNT = 48
  const bars: number[] = []
  for (let i = 0; i < COUNT; i += 1) {
    const start = Math.floor((i / COUNT) * peaks.length)
    const end = Math.max(start + 1, Math.floor(((i + 1) / COUNT) * peaks.length))
    let max = 0
    for (let j = start; j < end; j += 1) max = Math.max(max, peaks[j] ?? 0)
    bars.push(Math.max(0, Math.min(1, max)))
  }
  return (
    <div className="clip__wave" aria-hidden="true">
      {bars.map((peak, i) => (
        <i key={i} style={{ height: `${Math.max(6, Math.round(peak * 100))}%` }} />
      ))}
    </div>
  )
}
