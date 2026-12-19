/**
 * Session View — the performance grid.
 *
 * Tracks are columns. Scenes are rows. The scene buttons sit on the right,
 * one per row. Each column ends in a stop control for that track.
 * An empty slot stops the track; it does not fire the scene.
 */

import type { CSSProperties } from 'react'
import type { DddEngine, ClipPlaybackState } from '../core/engine/Engine'
import { getSlot, hasSolo, type Project, type TrackId } from '../core/types'
import { ClipSlot } from './ClipSlot'
import { TrackHeader } from './TrackHeader'

interface SessionViewProps {
  project: Project
  engine: DddEngine
  clipStates: Record<string, ClipPlaybackState>
  activeScene: number | null
  /** Track highlighted as the one the detail pane is editing. */
  selectedTrackId: TrackId | null
  /** Track whose device chain is the open detail tab. */
  rackTrackId: TrackId | null
  onSelectTrack: (trackId: TrackId) => void
  onLaunchClip: (trackId: TrackId, slotIndex: number) => void
  onStopClip: (trackId: TrackId, slotIndex: number) => void
  onStopTrack: (trackId: TrackId) => void
  onCreateClip: (trackId: TrackId, slotIndex: number) => void
  onEditClip: (trackId: TrackId, slotIndex: number) => void
  onMoveClip: (fromTrackId: TrackId, fromSlot: number, toTrackId: TrackId, toSlot: number) => void
  onCopyClip: (fromTrackId: TrackId, fromSlot: number, toTrackId: TrackId, toSlot: number) => void
  onDeleteTrack: (trackId: TrackId) => void
  onAddTrack: () => void
  onAddScene: () => void
  onDeleteScene: (sceneIndex: number) => void
  onRenameScene: (sceneIndex: number, name: string) => void
  onLaunchScene: (sceneIndex: number) => void
  /** Clip shown in the detail pane, so its slot can draw a ring. */
  selectedClipId: string | null
  onRenameTrack: (trackId: TrackId, name: string) => void
  onVolume: (trackId: TrackId, value: number) => void
  onPan: (trackId: TrackId, value: number) => void
  onToggle: (trackId: TrackId, key: 'muted' | 'solo' | 'armed') => void
  onOpenRack: (trackId: TrackId) => void
}

export function SessionView({
  project,
  engine,
  clipStates,
  activeScene,
  selectedTrackId,
  rackTrackId,
  onSelectTrack,
  onLaunchClip,
  onStopClip,
  onStopTrack,
  onCreateClip,
  onEditClip,
  onMoveClip,
  onCopyClip,
  onDeleteTrack,
  onAddTrack,
  onAddScene,
  onDeleteScene,
  onRenameScene,
  onLaunchScene,
  selectedClipId,
  onRenameTrack,
  onVolume,
  onPan,
  onToggle,
  onOpenRack,
}: SessionViewProps) {
  const soloActive = hasSolo(project)
  const sceneCount = project.scenes.length
  const trackCount = project.tracks.length
  const sceneColumn = trackCount + 1

  return (
    <div className="session">
      <div
        className="session__grid"
        style={{
          gridTemplateColumns: `repeat(${Math.max(trackCount, 1)}, minmax(var(--cell-w, 148px), 1fr)) 96px`,
          gridTemplateRows: `auto repeat(${sceneCount}, var(--slot-h)) 34px`,
        }}
      >
        {project.tracks.map((track, column) => (
          <TrackHeader
            key={track.id}
            track={track}
            engine={engine}
            isRowSoloActive={soloActive}
            onRename={onRenameTrack}
            onVolume={onVolume}
            onPan={onPan}
            onToggle={onToggle}
            onOpenRack={onOpenRack}
            onDelete={onDeleteTrack}
            onSelect={onSelectTrack}
            rackOpen={rackTrackId === track.id}
            selected={selectedTrackId === track.id}
            style={{ gridColumn: column + 1, gridRow: 1 }}
          />
        ))}

        <div className="session__legend" style={{ gridColumn: sceneColumn, gridRow: 1 }}>
          Escenas
        </div>

        {project.scenes.map((scene, row) => {
          const gridRow = row + 2
          return (
            <SceneRow
              key={scene.id}
              project={project}
              clipStates={clipStates}
              sceneIndex={row}
              gridRow={gridRow}
              sceneColumn={sceneColumn}
              active={activeScene === row}
              sceneName={scene.name}
              onSelectTrack={onSelectTrack}
              onLaunchClip={onLaunchClip}
              onStopClip={onStopClip}
              onStopTrack={onStopTrack}
              onCreateClip={onCreateClip}
              onEditClip={onEditClip}
              onMoveClip={onMoveClip}
              onCopyClip={onCopyClip}
              onDeleteScene={onDeleteScene}
              onRenameScene={onRenameScene}
              onLaunchScene={onLaunchScene}
              selectedClipId={selectedClipId}
            />
          )
        })}

        {project.tracks.map((track, column) => (
          <button
            key={`stop:${track.id}`}
            type="button"
            className="trackstop"
            style={{ gridColumn: column + 1, gridRow: sceneCount + 2 }}
            onClick={() => onStopTrack(track.id)}
            title={`Parar los clips de ${track.name}`}
            aria-label={`Parar ${track.name}`}
          >
            ■
          </button>
        ))}
      </div>

      <div className="session__tools">
        <button type="button" className="btn" onClick={onAddTrack} title="Añadir una pista">
          + Pista
        </button>
        <button type="button" className="btn" onClick={onAddScene} title="Añadir una escena">
          + Escena
        </button>
      </div>
    </div>
  )
}

/** One scene: a clip cell per track, then the scene button on the right. */
function SceneRow(props: {
  project: Project
  clipStates: Record<string, ClipPlaybackState>
  sceneIndex: number
  gridRow: number
  sceneColumn: number
  active: boolean
  sceneName: string
  onSelectTrack: (trackId: TrackId) => void
  onLaunchClip: SessionViewProps['onLaunchClip']
  onStopClip: SessionViewProps['onStopClip']
  onStopTrack: SessionViewProps['onStopTrack']
  onCreateClip: SessionViewProps['onCreateClip']
  onEditClip: SessionViewProps['onEditClip']
  onMoveClip: SessionViewProps['onMoveClip']
  onCopyClip: SessionViewProps['onCopyClip']
  onDeleteScene: SessionViewProps['onDeleteScene']
  onRenameScene: SessionViewProps['onRenameScene']
  onLaunchScene: SessionViewProps['onLaunchScene']
  selectedClipId: string | null
}) {
  const {
    project,
    clipStates,
    sceneIndex,
    gridRow,
    sceneColumn,
    active,
    sceneName,
    onSelectTrack,
    onLaunchClip,
    onStopClip,
    onStopTrack,
    onCreateClip,
    onEditClip,
    onMoveClip,
    onCopyClip,
    onDeleteScene,
    onRenameScene,
    onLaunchScene,
    selectedClipId,
  } = props

  return (
    <>
      {project.tracks.map((track, column) => {
        const clip = getSlot(project, track.id, sceneIndex)
        const state = clipStates[`${track.id}:${sceneIndex}`] ?? 'stopped'
        const peaks = clip && clip.content.kind === 'audio'
          ? (project.assets[clip.content.assetId]?.peaks ?? null)
          : null
        const place: CSSProperties = { gridColumn: column + 1, gridRow }
        return (
          <ClipSlot
            key={`${track.id}:${sceneIndex}`}
            clip={clip}
            state={state}
            style={place}
            beatsPerBar={project.timeSignature[0]}
            selected={clip?.id === selectedClipId}
            trackId={track.id}
            slotIndex={sceneIndex}
            peaks={peaks}
            onCreate={() => onCreateClip(track.id, sceneIndex)}
            onEdit={() => onEditClip(track.id, sceneIndex)}
            onMoveClip={onMoveClip}
            onCopyClip={onCopyClip}
            onLaunch={() => {
              onSelectTrack(track.id)
              onLaunchClip(track.id, sceneIndex)
            }}
            onStop={() => {
              onSelectTrack(track.id)
              if (clip) onStopClip(track.id, sceneIndex)
              else onStopTrack(track.id)
            }}
          />
        )
      })}
      <div
        className={`scene${active ? ' is-active' : ''}`}
        style={{ gridColumn: sceneColumn, gridRow }}
      >
        <input
          className="scene__name"
          value={sceneName}
          spellCheck={false}
          onChange={(e) => onRenameScene(sceneIndex, e.target.value)}
          aria-label={`Nombre de la escena ${sceneName}`}
        />
        <button
          type="button"
          className="scene__launch"
          onClick={() => onLaunchScene(sceneIndex)}
          title={`Disparar la escena "${sceneName}"`}
        >
          <span className="scene__num">{sceneIndex + 1}</span>
        </button>
        <button
          type="button"
          className="scene__del"
          onClick={() => onDeleteScene(sceneIndex)}
          title={`Eliminar la escena "${sceneName}"`}
          aria-label={`Eliminar la escena ${sceneName}`}
        >
          ×
        </button>
      </div>
    </>
  )
}
