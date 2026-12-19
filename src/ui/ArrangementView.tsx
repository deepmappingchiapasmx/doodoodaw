/**
 * Arrangement View — the timeline.
 *
 * Rows are tracks, horizontal position is time in beats. Clips can be dragged
 * to move and dragged by their right edge to resize; both snap to the project's
 * quantise grid, so material stays locked to the tempo.
 *
 * This is a Phase 1.5 timeline: clips carry their sound but there is no clip
 * editing, automation or warping UI yet. See ROADMAP.md.
 */

import { useEffect, useMemo, useRef } from 'react'
import type { TransportSnapshot } from '../core/engine/Engine'
import { findClip, quantise, type ArrangementClip, type Project, type TrackId } from '../core/types'

interface ArrangementViewProps {
  project: Project
  snapshot: TransportSnapshot
  selectedId: string | null
  pxPerBeat: number
  onZoom: (pxPerBeat: number) => void
  onMove: (id: string, startBeat: number) => void
  onResize: (id: string, lengthBeats: number) => void
  onSelect: (id: string | null) => void
  onRemove: (id: string) => void
  onDuplicate: (id: string) => void
  onAppendFromTrack: (trackId: TrackId) => void
  onSelectTrack: (trackId: TrackId) => void
}

const MIN_BEATS = 64

export function ArrangementView({
  project,
  snapshot,
  selectedId,
  pxPerBeat,
  onZoom,
  onMove,
  onResize,
  onSelect,
  onRemove,
  onDuplicate,
  onAppendFromTrack,
  onSelectTrack,
}: ArrangementViewProps) {
  const dragRef = useRef<DragState | null>(null)
  const beatsPerBar = project.timeSignature[0]
  const gridBeats = project.scale.gridBeats

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      const target = event.target
      if (target instanceof HTMLElement) {
        const tag = target.tagName
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable) return
      }

      const entry = selectedId
        ? project.arrangement.find((c) => c.id === selectedId)
        : undefined

      if (!event.ctrlKey && !event.metaKey && !event.altKey) {
        if (event.key === '+' || event.key === '=') {
          event.preventDefault()
          onZoom(Math.min(80, pxPerBeat + 8))
          return
        }
        if (event.key === '-') {
          event.preventDefault()
          onZoom(Math.max(12, pxPerBeat - 8))
          return
        }
        if (entry) {
          if (event.key === 'Delete' || event.key === 'Backspace') {
            event.preventDefault()
            onRemove(entry.id)
            return
          }
          if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
            event.preventDefault()
            const delta = event.key === 'ArrowRight' ? gridBeats : -gridBeats
            onMove(entry.id, Math.max(0, entry.startBeat + delta))
            return
          }
        }
      }

      if ((event.ctrlKey || event.metaKey) && !event.shiftKey && !event.altKey) {
        if ((event.key === 'd' || event.key === 'D') && entry) {
          event.preventDefault()
          onDuplicate(entry.id)
          return
        }
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [selectedId, project.arrangement, pxPerBeat, gridBeats, onZoom, onMove, onRemove, onDuplicate])

  const totalBeats = useMemo(() => {
    const end = project.arrangement.reduce((max, c) => Math.max(max, c.startBeat + c.lengthBeats), 0)
    return Math.max(MIN_BEATS, Math.ceil((Math.max(end, snapshot.positionBeats) + 16) / beatsPerBar) * beatsPerBar)
  }, [project.arrangement, snapshot.positionBeats, beatsPerBar])

  const barCount = totalBeats / beatsPerBar
  const timelineWidth = totalBeats * pxPerBeat

  const beginDrag = (
    event: React.PointerEvent<HTMLElement>,
    entry: ArrangementClip,
    mode: 'move' | 'resize',
  ): void => {
    event.stopPropagation()
    event.currentTarget.setPointerCapture(event.pointerId)
    onSelect(entry.id)
    dragRef.current = {
      id: entry.id,
      mode,
      originX: event.clientX,
      originStart: entry.startBeat,
      originLength: entry.lengthBeats,
    }
  }

  const handleMove = (event: React.PointerEvent<HTMLElement>): void => {
    const drag = dragRef.current
    if (!drag || !event.currentTarget.hasPointerCapture(event.pointerId)) return
    const deltaBeats = (event.clientX - drag.originX) / pxPerBeat
    if (drag.mode === 'move') {
      const next = quantise(drag.originStart + deltaBeats, gridBeats)
      onMove(drag.id, Math.max(0, next))
    } else {
      const next = quantise(drag.originLength + deltaBeats, gridBeats)
      onResize(drag.id, Math.max(gridBeats, next))
    }
  }

  const endDrag = (event: React.PointerEvent<HTMLElement>): void => {
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId)
    }
    dragRef.current = null
  }

  const barTicks: number[] = []
  for (let i = 0; i <= barCount; i += 1) barTicks.push(i * beatsPerBar)

  return (
    <div className="arr">
      <div className="arr__toolbar">
        <span className="arr__toolbarLabel">Línea de tiempo</span>
        <span className="arr__hint">
          Play reproduce esta línea. El + copia el primer clip de la pista.
          Arrastra para mover · borde derecho para la duración · Supr borra ·
          Ctrl+D duplica · ←/→ mueve en rejilla · +/- zoom · rejilla {gridBeats}♩
        </span>
        <span className="transport__spacer" />
        <button
          type="button"
          className="btn btn--icon"
          onClick={() => onZoom(Math.max(12, pxPerBeat - 8))}
          title="Alejar"
          aria-label="Alejar la línea de tiempo"
        >
          −
        </button>
        <button
          type="button"
          className="btn btn--icon"
          onClick={() => onZoom(Math.min(80, pxPerBeat + 8))}
          title="Acercar"
          aria-label="Acercar la línea de tiempo"
        >
          +
        </button>
      </div>

      <div className="arr__scroll">
        <div className="arr__canvas" style={{ width: timelineWidth + 200 }}>
          {/* ruler */}
          <div className="arr__ruler">
            <div className="arr__rulerCorner" />
            <div className="arr__rulerTicks" style={{ width: timelineWidth }}>
              {barTicks.map((beat) => (
                <div key={beat} className="arr__barTick" style={{ left: beat * pxPerBeat }}>
                  <span className="arr__barNum">{Math.round(beat / beatsPerBar) + 1}</span>
                </div>
              ))}
            </div>
          </div>

          {/* playhead */}
          <div
            className="arr__playhead"
            style={{ left: 200 + snapshot.positionBeats * pxPerBeat }}
          />

          {/* lanes */}
          {project.tracks.map((track) => (
            <div className="arr__row" key={track.id}>
              <div className="arr__trackLabel" onClick={() => onSelectTrack(track.id)}>
                <span className="arr__trackSwatch" style={{ background: track.color }} />
                <span className="arr__trackName" title={track.name}>
                  {track.name}
                </span>
                <button
                  type="button"
                  className="btn btn--icon"
                  onClick={() => onAppendFromTrack(track.id)}
                  title={`Añadir un clip de "${track.name}" al final de la línea de tiempo`}
                  aria-label={`Añadir clip de ${track.name}`}
                >
                  +
                </button>
              </div>
              <div
                className="arr__lane"
                style={{ width: timelineWidth }}
                onPointerDown={() => onSelect(null)}
              >
                {project.arrangement
                  .filter((entry) => entry.trackId === track.id)
                  .map((entry) => (
                    <TimelineClip
                      key={entry.id}
                      entry={entry}
                      project={project}
                      selected={entry.id === selectedId}
                      pxPerBeat={pxPerBeat}
                      onBegin={beginDrag}
                      onMove={handleMove}
                      onEnd={endDrag}
                      onRemove={onRemove}
                    />
                  ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

interface DragState {
  id: string
  mode: 'move' | 'resize'
  originX: number
  originStart: number
  originLength: number
}

function TimelineClip({
  entry,
  project,
  selected,
  pxPerBeat,
  onBegin,
  onMove,
  onEnd,
  onRemove,
}: {
  entry: ArrangementClip
  project: Project
  selected: boolean
  pxPerBeat: number
  onBegin: (e: React.PointerEvent<HTMLElement>, entry: ArrangementClip, mode: 'move' | 'resize') => void
  onMove: (e: React.PointerEvent<HTMLElement>) => void
  onEnd: (e: React.PointerEvent<HTMLElement>) => void
  onRemove: (id: string) => void
}) {
  const located = findClip(project, entry.clipId)
  if (!located) return null
  const { clip } = located

  return (
    <div
      className={`arrClip${selected ? ' is-selected' : ''}`}
      style={{
        left: entry.startBeat * pxPerBeat,
        width: Math.max(14, entry.lengthBeats * pxPerBeat - 2),
        background: clip.color,
      }}
      onPointerDown={(e) => onBegin(e, entry, 'move')}
      onPointerMove={onMove}
      onPointerUp={onEnd}
      onKeyDown={(e) => {
        if (e.key === 'Delete' || e.key === 'Backspace') {
          e.preventDefault()
          onRemove(entry.id)
        }
      }}
      tabIndex={0}
      role="button"
      aria-label={`${clip.name} en el compás ${Math.round(entry.startBeat / project.timeSignature[0]) + 1}`}
      title={`${clip.name} — ${entry.lengthBeats}♩ desde ${entry.startBeat}♩`}
    >
      <span className="arrClip__name">{clip.name}</span>
      <span
        className="arrClip__handle"
        onPointerDown={(e) => onBegin(e, entry, 'resize')}
        onPointerMove={onMove}
        onPointerUp={onEnd}
        title="Arrastrar para cambiar la duración"
      />
    </div>
  )
}