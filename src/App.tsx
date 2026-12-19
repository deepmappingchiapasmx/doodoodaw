/**
 * DooDooDaw - application shell.
 *
 * Owns the project state and wires the UI to the engine through the DddEngine
 * interface. This is the only place where project state and engine state are
 * kept in sync.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { ClipPlaybackState, DddEngine, TransportSnapshot, TriggerHandle } from './core/engine/Engine'
import { WebAudioEngine } from './core/engine/WebAudioEngine'
import { NativeEngineBridge } from './core/engine/NativeEngineBridge'
import { beatsForDuration, snapToBars } from './core/audio/assets'
import { EFFECTS } from './core/audio/effects'
import { downloadWav } from './core/audio/wav'
import { createEmptyProject, createStarterProject } from './core/project/starterProject'
import {
  downloadProject,
  loadFromLocalStorage,
  pickProjectFile,
  saveToLocalStorage,
} from './core/project/serialization'
import {
  DEFAULT_STEPS,
  VOICE_CATEGORY,
  VOICE_LABELS,
  createId,
  createPadGrid,
  createScene,
  createSequencer,
  createTrack,
  isTrackAudible,
  type ArpMode,
  type AudioAsset,
  type Clip,
  type ClipLocation,
  type EffectId,
  type PadPreset,
  type OscPatch,
  type Project,
  type ProjectSnapshot,
  type ScaleSettings,
  type SynthVoice,
  type Track,
  type TrackId,
  type TrackSequencer,
} from './core/types'
import { ArrangementView } from './ui/ArrangementView'
import { DeviceRack } from './ui/DeviceRack'
import { LibraryView } from './ui/LibraryView'
import { PadsView } from './ui/PadsView'
import { SequencerView } from './ui/SequencerView'
import { ScaleBar } from './ui/ScaleBar'
import { formatBars } from './ui/ClipSlot'
import { SessionView } from './ui/SessionView'
import { TransportBar, type ViewMode } from './ui/TransportBar'
import { VoicePad } from './ui/VoicePad'

type StatusKind = 'info' | 'ok' | 'error'

interface Status {
  message: string
  kind: StatusKind
}

const IDLE_SNAPSHOT: TransportSnapshot = { playing: false, bpm: 120, positionBeats: 0 }

export function App() {
  const [project, setProjectRaw] = useState<Project>(() => loadFromLocalStorage() ?? createStarterProject())
  const [view, setView] = useState<ViewMode>('session')
  const [clipStates, setClipStates] = useState<Record<string, ClipPlaybackState>>({})
  const [snapshot, setSnapshot] = useState<TransportSnapshot>(IDLE_SNAPSHOT)
  const [activeScene, setActiveScene] = useState<number | null>(null)
  const [status, setStatus] = useState<Status>({ message: 'Iniciando motor de audio…', kind: 'info' })
  const [engineReady, setEngineReady] = useState(false)
  const [engine, setEngine] = useState<DddEngine | null>(null)

  /** Deshacer/rehacer: pila de snapshots y índice actual. */
  const [undoHistory, setUndoHistory] = useState<ProjectSnapshot[]>(project.undoHistory ?? [])
  const [undoIndex, setUndoIndex] = useState<number>(project.undoHistory ? project.undoHistory.length - 1 : -1)

  // Wrapper que empuja un snapshot antes de aplicar el nuevo proyecto.
  const setProject = useCallback((next: Project | ((prev: Project) => Project)): void => {
    const prev = projectRef.current
    const nextProject = typeof next === 'function' ? (next as (prev: Project) => Project)(prev) : next
    // Empuja snapshot solo si el proyecto cambió realmente.
    if (JSON.stringify(nextProject) !== JSON.stringify(prev)) {
      const snap: ProjectSnapshot = {
        id: createId(),
        name: `Estado ${undoHistory.length + 1}`,
        timestamp: Date.now(),
        project: prev,
      }
      const nextHistory = [...undoHistory.slice(0, undoIndex + 1), snap]
      // Limita el historial a los últimos 50 estados.
      const trimmed = nextHistory.slice(-50)
      setUndoHistory(trimmed)
      setUndoIndex(trimmed.length - 1)
    }
    setProjectRaw(nextProject)
  }, [project, undoHistory, undoIndex])

  const undo = useCallback(() => {
    if (undoIndex <= 0) return
    const prev = undoHistory[undoIndex - 1]
    if (!prev) return
    setUndoIndex(undoIndex - 1)
    setProjectRaw(prev.project)
    void engineRef.current?.loadProject(prev.project)
  }, [undoIndex, undoHistory])

  const redo = useCallback(() => {
    if (undoIndex >= undoHistory.length - 1) return
    const next = undoHistory[undoIndex + 1]
    if (!next) return
    setUndoIndex(undoIndex + 1)
    setProjectRaw(next.project)
    void engineRef.current?.loadProject(next.project)
  }, [undoIndex, undoHistory])

  // Pad assignment and arrangement editing share this selection.
  const [activeClip, setActiveClip] = useState<ClipLocation | null>(null)
  const [selectedArrangementId, setSelectedArrangementId] = useState<string | null>(null)
  const [pxPerBeat, setPxPerBeat] = useState(40)
  const [libraryTargetTrackId, setLibraryTargetTrackId] = useState<TrackId | null>(null)
  /** Track the detail pane follows. Null until the user picks one. */
  const [selectedTrackId, setSelectedTrackId] = useState<TrackId | null>(null)
  const [detailTab, setDetailTab] = useState<'notes' | 'devices' | 'voice'>('notes')
  const [browserOpen, setBrowserOpen] = useState(true)
  const [detailOpen, setDetailOpen] = useState(true)

  // Step sequencer: current step per track, pushed by the engine.
  const [playingSteps, setPlayingSteps] = useState<Record<string, number>>({})

  // Live voice
  const [micTrackId, setMicTrackId] = useState<TrackId | null>(null)
  const [micOpen, setMicOpen] = useState(false)
  const [micError, setMicError] = useState<string | null>(null)
  const [activeVoicePad, setActiveVoicePad] = useState<string | null>(null)

  // Live loop recording
  const [recording, setRecording] = useState(false)
  const [recordedSeconds, setRecordedSeconds] = useState(0)
  /** Loops captured with REC, newest first. */
  const [recordedAssets, setRecordedAssets] = useState<AudioAsset[]>([])
  /** Metronome click toggle (transport setting, not saved). */
  const [metronomeEnabled, setMetronomeEnabled] = useState(false)

  const engineRef = useRef<DddEngine | null>(null)
  const oscPreviewRef = useRef<TriggerHandle | null>(null)
  const projectRef = useRef(project)
  projectRef.current = project

  // ---- engine lifecycle -------------------------------------------------

  useEffect(() => {
    // En entorno Tauri (desktop) se usa el motor nativo vía IPC; en el
    // navegador plano se usa el prototipo Web Audio API.
    const isTauri = typeof window !== 'undefined' && !!(window as unknown as { __TAURI__?: unknown }).__TAURI__
    const instance: DddEngine = isTauri ? new NativeEngineBridge() : new WebAudioEngine()
    engineRef.current = instance
    setEngine(instance)

    const offTransport = instance.on('transportChange', setSnapshot)
    const offClip = instance.on('clipStateChange', (trackId, slotIndex, state) => {
      const key = `${trackId}:${slotIndex}`
      setClipStates((prev) => (prev[key] === state ? prev : { ...prev, [key]: state }))
    })
    const offRecording = instance.on('recordingChange', setRecording)
    const offStep = instance.on('sequencerStep', (trackId, stepIndex) => {
      setPlayingSteps((prev) =>
        prev[trackId] === stepIndex ? prev : { ...prev, [trackId]: stepIndex },
      )
    })
    const offMic = instance.on('micChange', (_trackId, open) => setMicOpen(open))

    let cancelled = false
    void instance
      .init()
      .then(() => instance.loadProject(projectRef.current))
      .then(() => {
        if (cancelled) return
        setEngineReady(true)
        setSnapshot(instance.getTransportSnapshot())
        setStatus({
          message: isTauri
            ? 'Listo. Motor nativo (Tauri) activo. Tab alterna Session y Arrangement.'
            : 'Listo. Tab alterna Session y Arrangement. Los clips esperan a la rejilla.',
          kind: 'ok',
        })
      })
      .catch((err: unknown) => {
        if (cancelled) return
        setStatus({ message: `No se pudo iniciar el audio: ${String(err)}`, kind: 'error' })
      })

    return () => {
      cancelled = true
      offTransport()
      offClip()
      offRecording()
      offStep()
      offMic()
      engineRef.current = null
      void instance.dispose()
    }
  }, [])

  // ---- project side effects --------------------------------------------

  useEffect(() => {
    const active = engineRef.current
    if (!active || !engineReady) return
    active.syncProject(project)
    active.setTransportSettings(project.bpm, project.scale.gridBeats)
    for (const track of project.tracks) {
      active.setTrackParam(track.id, 'volume', track.mixer.volume)
      active.setTrackParam(track.id, 'pan', track.mixer.pan)
      active.setTrackAudibility(track.id, isTrackAudible(project, track))
    }
  }, [project, engineReady])

  // Autosave: persist to this browser shortly after the last edit.
  useEffect(() => {
    const id = window.setTimeout(() => saveToLocalStorage(projectRef.current), 15000)
    return () => window.clearTimeout(id)
  }, [project])

  // ---- session view handlers -------------------------------------------

  const selectTrack = useCallback((trackId: TrackId) => {
    setSelectedTrackId(trackId)
    setLibraryTargetTrackId(trackId)
  }, [])

  const launchClip = useCallback(
    (trackId: TrackId, slotIndex: number) => {
      const found = locateSlot(projectRef.current, trackId, slotIndex)
      // The clip you just played becomes the one Shift+click will assign.
      if (found) setActiveClip(found)
      selectTrack(trackId)
      engineRef.current?.launchClip(trackId, slotIndex)
    },
    [selectTrack],
  )

  const stopClip = useCallback((trackId: TrackId, slotIndex: number) => {
    engineRef.current?.stopClip(trackId, slotIndex)
  }, [])

  const stopTrack = useCallback((trackId: TrackId) => {
    selectTrack(trackId)
    const row = projectRef.current.slots[trackId] ?? []
    row.forEach((clip, index) => {
      if (clip) engineRef.current?.stopClip(trackId, index)
    })
  }, [selectTrack])

  const onCreateClip = useCallback((trackId: TrackId, slotIndex: number) => {
    const prev = projectRef.current
    const track = prev.tracks.find((t) => t.id === trackId)
    if (!track) return
    const row = [...(prev.slots[trackId] ?? [])]
    if (row[slotIndex]) return
    const clip: Clip = {
      id: createId(),
      name: track.name,
      color: track.color,
      lengthBeats: prev.timeSignature[0],
      content: { kind: 'synth', voice: voiceOnTrack(prev, trackId) },
    }
    while (row.length <= slotIndex) row.push(null)
    row[slotIndex] = clip
    setProject({ ...prev, slots: { ...prev.slots, [trackId]: row } })
    setActiveClip({ trackId, clip, slotIndex })
    selectTrack(trackId)
    setDetailOpen(true)
  }, [selectTrack])

  const onEditClip = useCallback((trackId: TrackId, slotIndex: number) => {
    const found = locateSlot(projectRef.current, trackId, slotIndex)
    if (found) setActiveClip(found)
    selectTrack(trackId)
    setDetailTab('notes')
    setDetailOpen(true)
  }, [selectTrack])

  const onMoveClip = useCallback((
    fromTrackId: TrackId,
    fromSlot: number,
    toTrackId: TrackId,
    toSlot: number,
  ) => {
    setProject((prev) => {
      const fromRow = [...(prev.slots[fromTrackId] ?? [])]
      const moving = fromRow[fromSlot]
      if (!moving || fromSlot === toSlot && fromTrackId === toTrackId) return prev
      const sameTrack = fromTrackId === toTrackId
      const toRow = sameTrack ? fromRow : [...(prev.slots[toTrackId] ?? [])]
      while (toRow.length <= toSlot) toRow.push(null)
      const displaced = toRow[toSlot] ?? null
      toRow[toSlot] = moving
      fromRow[fromSlot] = displaced
      const slots = { ...prev.slots, [fromTrackId]: fromRow }
      if (!sameTrack) slots[toTrackId] = toRow
      return { ...prev, slots }
    })
    selectTrack(toTrackId)
  }, [selectTrack])

  /** Alt+drag duplicates a clip into the target slot instead of moving it. */
  const onCopyClip = useCallback((
    fromTrackId: TrackId,
    fromSlot: number,
    toTrackId: TrackId,
    toSlot: number,
  ) => {
    setProject((prev) => {
      const source = prev.slots[fromTrackId]?.[fromSlot]
      if (!source) return prev
      if (fromTrackId === toTrackId && fromSlot === toSlot) return prev
      const toRow = [...(prev.slots[toTrackId] ?? [])]
      while (toRow.length <= toSlot) toRow.push(null)
      const copy: Clip = { ...source, id: createId(), name: `${source.name} copia` }
      toRow[toSlot] = copy
      return { ...prev, slots: { ...prev.slots, [toTrackId]: toRow } }
    })
    selectTrack(toTrackId)
  }, [selectTrack])

  /** Empty a Session slot and stop its clip (quantised, like a normal stop). */
  const onClearClip = useCallback((trackId: TrackId, slotIndex: number) => {
    engineRef.current?.stopClip(trackId, slotIndex)
    setProject((prev) => {
      const row = [...(prev.slots[trackId] ?? [])]
      if (!row[slotIndex]) return prev
      row[slotIndex] = null
      return { ...prev, slots: { ...prev.slots, [trackId]: row } }
    })
    setActiveClip(null)
  }, [])

  const onClipName = useCallback((trackId: TrackId, slotIndex: number, name: string) => {
    setProject((prev) => replaceSlot(prev, trackId, slotIndex, (clip) => ({ ...clip, name })))
  }, [])

  const onClipBars = useCallback((trackId: TrackId, slotIndex: number, bars: number) => {
    const beatsPerBar = projectRef.current.timeSignature[0]
    const lengthBeats = Math.max(1, bars) * beatsPerBar
    setProject((prev) => replaceSlot(prev, trackId, slotIndex, (clip) => ({ ...clip, lengthBeats })))
  }, [])

  /** Append an empty track with one empty slot per scene. */
  const onAddTrack = useCallback(() => {
    setProject((prev) => {
      const track = createTrack(`Pista ${prev.tracks.length + 1}`, prev.tracks.length)
      return {
        ...prev,
        tracks: [...prev.tracks, track],
        slots: { ...prev.slots, [track.id]: prev.scenes.map(() => null) },
      }
    })
  }, [])

  /** Append an empty scene (a new row) to every track. */
  const onAddScene = useCallback(() => {
    setProject((prev) => {
      const scene = createScene(`Escena ${prev.scenes.length + 1}`)
      const slots: Record<TrackId, (Clip | null)[]> = {}
      for (const track of prev.tracks) {
        slots[track.id] = [...(prev.slots[track.id] ?? []), null]
      }
      return { ...prev, scenes: [...prev.scenes, scene], slots }
    })
  }, [])

  /** Delete a track, cleaning up its clips, arrangement entries and pads. */
  const onDeleteTrack = useCallback((trackId: TrackId) => {
    const prev = projectRef.current
    if (prev.tracks.length <= 1) {
      setStatus({ message: 'El proyecto necesita al menos una pista.', kind: 'error' })
      return
    }
    engineRef.current?.removeTrack(trackId)
    setProject((p) => {
      const slots = { ...p.slots }
      delete slots[trackId]
      return {
        ...p,
        tracks: p.tracks.filter((t) => t.id !== trackId),
        slots,
        arrangement: p.arrangement.filter((c) => c.trackId !== trackId),
        pads: {
          ...p.pads,
          pads: p.pads.pads.map((pad) =>
            pad.trackId === trackId
              ? { ...pad, clipId: null, trackId: null, name: '', color: '#2b2b2b' }
              : pad,
          ),
        },
      }
    })
    if (selectedTrackId === trackId) setSelectedTrackId(null)
    if (micTrackId === trackId) {
      setMicTrackId(null)
      setMicOpen(false)
    }
  }, [selectedTrackId, micTrackId])

  /** Delete a scene row: shift later slots down, drop dangling refs, stop audio. */
  const onDeleteScene = useCallback((sceneIndex: number) => {
    const prev = projectRef.current
    if (prev.scenes.length <= 1) {
      setStatus({ message: 'El proyecto necesita al menos una escena.', kind: 'error' })
      return
    }
    const removedIds = new Set<string>()
    for (const track of prev.tracks) {
      const clip = prev.slots[track.id]?.[sceneIndex]
      if (clip) removedIds.add(clip.id)
    }
    const scenes = prev.scenes.filter((_, i) => i !== sceneIndex)
    const slots: Record<TrackId, (Clip | null)[]> = {}
    for (const track of prev.tracks) {
      slots[track.id] = (prev.slots[track.id] ?? []).filter((_, i) => i !== sceneIndex)
    }
    const next: Project = {
      ...prev,
      scenes,
      slots,
      arrangement: prev.arrangement.filter((c) => !removedIds.has(c.clipId)),
      pads: {
        ...prev.pads,
        pads: prev.pads.pads.map((pad) =>
          pad.clipId && removedIds.has(pad.clipId)
            ? { ...pad, clipId: null, trackId: null, name: '', color: '#2b2b2b' }
            : pad,
        ),
      },
    }
    setProject(next)
    setClipStates({})
    setActiveScene(null)
    setActiveClip(null)
    void engineRef.current?.loadProject(next)
  }, [])

  const onRenameScene = useCallback((sceneIndex: number, name: string) => {
    setProject((prev) => ({
      ...prev,
      scenes: prev.scenes.map((s, i) => (i === sceneIndex ? { ...s, name } : s)),
    }))
  }, [])

  const togglePlay = useCallback(() => {
    const active = engineRef.current
    if (!active) return
    if (snapshot.playing) {
      active.stop()
      setActiveScene(null)
      return
    }
    void active.play()
  }, [snapshot.playing])

  const stopAll = useCallback(() => {
    const active = engineRef.current
    active?.stop()
    active?.stopAllTriggers()
    setActiveScene(null)
    setClipStates({})
  }, [])

  const launchScene = useCallback((sceneIndex: number) => {
    setActiveScene(sceneIndex)
    void engineRef.current?.play(sceneIndex)
  }, [])

  /** Advance through the scenes in order, wrapping back to the first. */
  const launchNextScene = useCallback(() => {
    const count = projectRef.current.scenes.length
    if (count === 0) return
    const next = activeScene === null ? 0 : (activeScene + 1) % count
    setActiveScene(next)
    void engineRef.current?.play(next)
  }, [activeScene])

  const updateTrack = useCallback(
    (trackId: TrackId, mutate: (track: Project['tracks'][number]) => void) => {
      setProject((prev) => ({
        ...prev,
        tracks: prev.tracks.map((track) => {
          if (track.id !== trackId) return track
          const next = { ...track, mixer: { ...track.mixer } }
          mutate(next)
          return next
        }),
      }))
    },
    [],
  )

  const onRenameTrack = useCallback(
    (trackId: TrackId, name: string) => updateTrack(trackId, (t) => { t.name = name }),
    [updateTrack],
  )
  const onVolume = useCallback(
    (trackId: TrackId, value: number) => updateTrack(trackId, (t) => { t.mixer.volume = value }),
    [updateTrack],
  )
  const onPan = useCallback(
    (trackId: TrackId, value: number) => updateTrack(trackId, (t) => { t.mixer.pan = value }),
    [updateTrack],
  )
  const onToggle = useCallback(
    (trackId: TrackId, key: 'muted' | 'solo' | 'armed') =>
      updateTrack(trackId, (t) => { t.mixer[key] = !t.mixer[key] }),
    [updateTrack],
  )
  const onBpmChange = useCallback((bpm: number) => setProject((prev) => ({ ...prev, bpm })), [])

  const onMasterVolume = useCallback((value: number) => {
    engineRef.current?.setMasterVolume(value)
    setProject((prev) => ({ ...prev, masterVolume: value }))
  }, [])

  const onToggleMetronome = useCallback(() => {
    const next = !metronomeEnabled
    engineRef.current?.setMetronome(next)
    setMetronomeEnabled(next)
  }, [metronomeEnabled])

  // ---- arrangement handlers --------------------------------------------

  const onMoveArrangement = useCallback((id: string, startBeat: number) => {
    setProject((prev) => ({
      ...prev,
      arrangement: prev.arrangement.map((c) => (c.id === id ? { ...c, startBeat } : c)),
    }))
  }, [])

  const onResizeArrangement = useCallback((id: string, lengthBeats: number) => {
    setProject((prev) => ({
      ...prev,
      arrangement: prev.arrangement.map((c) => (c.id === id ? { ...c, lengthBeats } : c)),
    }))
  }, [])

  const onRemoveArrangement = useCallback((id: string) => {
    setProject((prev) => ({ ...prev, arrangement: prev.arrangement.filter((c) => c.id !== id) }))
    setSelectedArrangementId(null)
  }, [])

  /** Duplicate an arrangement clip right after its original on the same lane. */
  const onDuplicateArrangement = useCallback((id: string) => {
    setProject((prev) => {
      const source = prev.arrangement.find((c) => c.id === id)
      if (!source) return prev
      const copy = {
        ...source,
        id: createId(),
        startBeat: source.startBeat + source.lengthBeats,
      }
      return { ...prev, arrangement: [...prev.arrangement, copy] }
    })
    setStatus({ message: 'Clip duplicado en la línea de tiempo.', kind: 'ok' })
  }, [])

  /** Place a copy of a track's first Session clip at the end of its lane. */
  const onAppendFromTrack = useCallback((trackId: TrackId) => {
    setProject((prev) => {
      const source = (prev.slots[trackId] ?? []).find((c): c is NonNullable<typeof c> => c !== null)
      if (!source) return prev
      const laneEnd = prev.arrangement
        .filter((c) => c.trackId === trackId)
        .reduce((max, c) => Math.max(max, c.startBeat + c.lengthBeats), 0)
      return {
        ...prev,
        arrangement: [
          ...prev.arrangement,
          {
            id: createId(),
            trackId,
            clipId: source.id,
            startBeat: laneEnd,
            lengthBeats: source.lengthBeats,
          },
        ],
      }
    })
  }, [])

  // ---- pad handlers -----------------------------------------------------

  const onAssignPad = useCallback((padId: string, source: ClipLocation) => {
    setProject((prev) => ({
      ...prev,
      pads: {
        ...prev.pads,
        pads: prev.pads.pads.map((pad) =>
          pad.id === padId
            ? { ...pad, clipId: source.clip.id, trackId: source.trackId, name: source.clip.name, color: source.clip.color }
            : pad,
        ),
      },
    }))
    setStatus({ message: `Pad asignado a "${source.clip.name}".`, kind: 'ok' })
  }, [])

  const onPadPresetChange = useCallback((preset: PadPreset) => {
    setProject((prev) => {
      const next = createPadGrid(preset)
      // Keep assignments that still fit; larger banks do not lose existing pads.
      next.pads = next.pads.map((pad, index) => {
        const old = prev.pads.pads[index]
        if (!old) return pad
        return { ...pad, clipId: old.clipId, trackId: old.trackId, name: old.name, color: old.color }
      })
      return { ...prev, pads: next }
    })
  }, [])

  const onScaleChange = useCallback((scale: ScaleSettings) => {
    setProject((prev) => ({ ...prev, scale }))
  }, [])

  // ---- project file actions --------------------------------------------

  const applyProject = useCallback((next: Project, message: string) => {
    setProject(next)
    setClipStates({})
    setActiveScene(null)
    setActiveClip(null)
    setSelectedArrangementId(null)
    saveToLocalStorage(next)
    setStatus({ message, kind: 'ok' })
    void engineRef.current?.loadProject(next)
  }, [])

  const onNew = useCallback(() => applyProject(createEmptyProject(), 'Proyecto nuevo creado.'), [applyProject])
  const onLoadExample = useCallback(() => applyProject(createStarterProject(), 'Proyecto de ejemplo cargado.'), [applyProject])

  const onSave = useCallback(() => {
    saveToLocalStorage(project)
    setStatus({ message: `Guardado "${project.name}" en este navegador.`, kind: 'ok' })
  }, [project])

  const onSaveAs = useCallback(() => {
    downloadProject(project)
    setStatus({ message: 'Proyecto exportado como archivo .json.', kind: 'ok' })
  }, [project])

  const onOpen = useCallback(() => {
    void pickProjectFile()
      .then((loaded) => applyProject(loaded, `Abierto "${loaded.name}".`))
      .catch((err: unknown) => setStatus({ message: String(err), kind: 'error' }))
  }, [applyProject])

  /**
   * Import audio files and drop them into the first audio track's free slots.
   * Length snaps to whole bars so imported material already lines up with the
   * tempo grid.
   */
  const onImportAudio = useCallback(() => {
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = 'audio/*'
    input.multiple = true
    input.onchange = () => {
      const files = Array.from(input.files ?? [])
      if (files.length === 0) return
      const active = engineRef.current
      if (!active) return
      void (async () => {
        try {
          let imported = 0
          for (const file of files) {
            const asset = await active.decodeAsset(file)
            setProject((prev) => {
              const lengthBeats = snapToBars(
                beatsForDuration(asset.durationSeconds, prev.bpm),
                prev.timeSignature[0],
              )
              return withNewClip(prev, asset, lengthBeats)
            })
            imported += 1
          }
          setStatus({
            message: `Importados ${imported} archivo(s). Pulsa ▶ Play para desbloquear el audio.`,
            kind: 'ok',
          })
        } catch (err) {
          setStatus({ message: `No se pudo importar el audio: ${String(err)}`, kind: 'error' })
        }
      })()
    }
    input.click()
  }, [])

  // ---- live loop recording --------------------------------------------

  const toggleRecording = useCallback(() => {
    const active = engineRef.current
    if (!active) return

    if (recording) {
      void (async () => {
        setStatus({ message: 'Procesando la grabación…', kind: 'info' })
        const asset = await active.stopRecording()
        setRecordedSeconds(0)
        if (!asset) {
          setStatus({ message: 'No se capturó audio. Comprueba que está sonando algo.', kind: 'error' })
          return
        }
        setRecordedAssets((prev) => [asset, ...prev])
        const { project: next, location } = placeRecordedLoop(projectRef.current, asset)
        setProject(next)
        setActiveClip(location)
        setStatus({
          message: `Loop "${asset.name}" capturado (${asset.durationSeconds.toFixed(1)}s), asignado al primer pad libre.`,
          kind: 'ok',
        })
      })()
      return
    }

    void active
      .startRecording()
      .then(() => setStatus({ message: 'Grabando la salida… pulsa REC para parar.', kind: 'info' }))
      .catch((err: unknown) => setStatus({ message: String(err), kind: 'error' }))
  }, [recording])

  // Elapsed counter while recording.
  useEffect(() => {
    if (!recording) return
    const id = window.setInterval(() => {
      const active = engineRef.current
      setRecordedSeconds(active ? Math.round(active.getRecordedSeconds()) : 0)
    }, 200)
    return () => window.clearInterval(id)
  }, [recording])

  // ---- library handlers -------------------------------------------------

  const onPlaceVoice = useCallback((voice: SynthVoice, trackId: TrackId) => {
    setProject((prev) => {
      const track = prev.tracks.find((t) => t.id === trackId)
      if (!track) return prev
      const clip = makeVoiceClip(voice, track.color, prev.timeSignature[0])
      const slots = { ...prev.slots }
      const row = [...(slots[trackId] ?? [])]
      const index = firstFreeSlot(row)
      if (index === row.length) row.push(clip)
      else row[index] = clip
      slots[trackId] = row
      return { ...prev, slots }
    })
    setStatus({ message: `"${VOICE_LABELS[voice]}" colocado en la pista.`, kind: 'ok' })
  }, [])

  const onPreviewVoice = useCallback((voice: SynthVoice) => {
    const active = engineRef.current
    const trackId = projectRef.current.tracks[0]?.id
    if (!active || !trackId) return
    const clip = makeVoiceClip(voice, '#7fb2ff', projectRef.current.timeSignature[0])
    active.triggerClip(trackId, clip)
  }, [])

  const onLoadRecorded = useCallback(
    (asset: AudioAsset) => {
      setProject((prev) => {
        const target =
          prev.tracks.find((t) => t.id === libraryTargetTrackId)?.id ??
          prev.tracks.find((t) => t.type === 'audio')?.id
        if (!target) return prev
        const track = prev.tracks.find((t) => t.id === target)
        const clip: Clip = {
          id: createId(),
          name: asset.name,
          color: track?.color ?? '#e8836a',
          lengthBeats: snapToBars(
            beatsForDuration(asset.durationSeconds, prev.bpm),
            prev.timeSignature[0],
          ),
          content: { kind: 'audio', assetId: asset.id },
        }
        const slots = { ...prev.slots }
        const row = [...(slots[target] ?? [])]
        const index = firstFreeSlot(row)
        if (index === row.length) row.push(clip)
        else row[index] = clip
        slots[target] = row
        return { ...prev, assets: { ...prev.assets, [asset.id]: asset }, slots }
      })
      setStatus({ message: `Grabación "${asset.name}" colocada en la pista destino.`, kind: 'ok' })
    },
    [libraryTargetTrackId],
  )

  /** Export a captured loop as a WAV file download. */
  const onExportWav = useCallback((asset: AudioAsset) => {
    downloadWav(asset)
    setStatus({ message: `"${asset.name}" exportado como WAV.`, kind: 'ok' })
  }, [])

// ---- step sequencer -------------------------------------------------

  const mutateSequencer = useCallback(
    (trackId: TrackId, mutate: (seq: TrackSequencer) => void) => {
      const track = projectRef.current.tracks.find((t) => t.id === trackId)
      if (!track?.sequencer) return
      const next: TrackSequencer = {
        ...track.sequencer,
        steps: track.sequencer.steps.map((s) => ({ ...s })),
      }
      mutate(next)
      // The engine keeps its own copy of the project, so mirror the change.
      engineRef.current?.setTrackSequencer(trackId, next)
      setProject((prev) => ({
        ...prev,
        tracks: prev.tracks.map((t) => (t.id === trackId ? { ...t, sequencer: next } : t)),
      }))
    },
    [],
  )

  const onAddSequencer = useCallback((trackId: TrackId) => {
    const track = projectRef.current.tracks.find((t) => t.id === trackId)
    if (!track) return
    // Drums by default; melodic tracks start in note mode.
    const mode = track.type === 'midi' || track.type === 'instrument' ? 'note' : 'drum'
    const voice: SynthVoice = mode === 'drum' ? 'kick' : 'pluck'
    const seq = createSequencer(voice, mode, DEFAULT_STEPS)
    engineRef.current?.setTrackSequencer(trackId, seq)
    setProject((prev) => ({
      ...prev,
      tracks: prev.tracks.map((t) => (t.id === trackId ? { ...t, sequencer: seq } : t)),
    }))
    setStatus({ message: `Secuenciador añadido a "${track.name}". Pulsa ▶ Play.`, kind: 'ok' })
  }, [])

  const onRemoveSequencer = useCallback((trackId: TrackId) => {
    engineRef.current?.setTrackSequencer(trackId, null)
    setProject((prev) => ({
      ...prev,
      tracks: prev.tracks.map((t) => (t.id === trackId ? { ...t, sequencer: null } : t)),
    }))
  }, [])

  const onToggleSequencer = useCallback(
    (trackId: TrackId) => mutateSequencer(trackId, (seq) => { seq.enabled = !seq.enabled }),
    [mutateSequencer],
  )

  const onToggleStep = useCallback(
    (trackId: TrackId, index: number) =>
      mutateSequencer(trackId, (seq) => {
        const step = seq.steps[index]
        if (step) step.on = !step.on
      }),
    [mutateSequencer],
  )

  const onStepVelocity = useCallback(
    (trackId: TrackId, index: number, value: number) =>
      mutateSequencer(trackId, (seq) => {
        const step = seq.steps[index]
        if (step) step.velocity = value
      }),
    [mutateSequencer],
  )

  /** Shift+click walks the note up the active scale, so it always fits. */
  const onCycleStepNote = useCallback(
    (trackId: TrackId, index: number) =>
      mutateSequencer(trackId, (seq) => {
        const step = seq.steps[index]
        if (!step) return
        step.note = (step.note + 1) % 12
      }),
    [mutateSequencer],
  )

  const onSequencerVoice = useCallback(
    (trackId: TrackId, voice: SynthVoice) =>
      mutateSequencer(trackId, (seq) => {
        seq.voice = voice
        seq.source = 'library'
      }),
    [mutateSequencer],
  )

  const onUseOsc = useCallback(
    (trackId: TrackId) =>
      mutateSequencer(trackId, (seq) => {
        seq.source = 'osc'
        // Melodic instrument: steps should carry a scale degree.
        seq.mode = 'note'
      }),
    [mutateSequencer],
  )

  const onOscPatch = useCallback(
    (trackId: TrackId, patch: OscPatch) =>
      mutateSequencer(trackId, (seq) => {
        seq.osc = patch
        seq.source = 'osc'
      }),
    [mutateSequencer],
  )

  const onAuditionOsc = useCallback((trackId: TrackId) => {
    const active = engineRef.current
    const track = projectRef.current.tracks.find((t) => t.id === trackId)
    const seq = track?.sequencer
    if (!active || !track || !seq) return
    if (oscPreviewRef.current) {
      active.stopTrigger(oscPreviewRef.current)
      oscPreviewRef.current = null
    }
    const clip: Clip = {
      id: `osc-preview-${trackId}`,
      name: 'Osciladores',
      color: track.color,
      lengthBeats: 2,
      content: { kind: 'osc', patch: seq.osc },
    }
    oscPreviewRef.current = active.triggerNote(trackId, clip, 0, 0.9)
  }, [])

  const onSequencerMode = useCallback(
    (trackId: TrackId, mode: 'drum' | 'note') =>
      mutateSequencer(trackId, (seq) => { seq.mode = mode }),
    [mutateSequencer],
  )

  const onArpMode = useCallback(
    (trackId: TrackId, mode: ArpMode) =>
      mutateSequencer(trackId, (seq) => { seq.arp.mode = mode }),
    [mutateSequencer],
  )

  const onArpRate = useCallback(
    (trackId: TrackId, rate: number) =>
      mutateSequencer(trackId, (seq) => { seq.arp.rate = rate }),
    [mutateSequencer],
  )

  /** Audition a step without waiting for the transport. */
  const onPreviewStep = useCallback((trackId: TrackId, index: number) => {
    const active = engineRef.current
    const track = projectRef.current.tracks.find((t) => t.id === trackId)
    if (!active || !track?.sequencer) return
    const step = track.sequencer.steps[index]
    if (!step?.on) return
    const seq = track.sequencer
    const clip: Clip = {
      id: `preview-${trackId}-${index}`,
      name: seq.source === 'osc' ? 'Osciladores' : VOICE_LABELS[seq.voice],
      color: track.color,
      lengthBeats: Math.max(0.25, projectRef.current.scale.gridBeats),
      content:
        seq.source === 'osc'
          ? { kind: 'osc', patch: seq.osc }
          : { kind: 'synth', voice: seq.voice },
    }
    active.triggerNote(trackId, clip, track.sequencer.mode === 'note' ? step.note : 0, step.velocity)
  }, [])

// ---- live voice ------------------------------------------------------

  const onToggleMic = useCallback(() => {
    const active = engineRef.current
    const trackId = micTrackId ?? projectRef.current.tracks[0]?.id
    if (!active || !trackId) return
    if (active.isMicOpen(trackId)) {
      active.stopMicrophone(trackId)
      setMicOpen(false)
      setActiveVoicePad(null)
      setStatus({ message: 'Micrófono cerrado.', kind: 'info' })
      return
    }
    void active
      .requestMicrophone(trackId)
      .then(() => {
        setMicTrackId(trackId)
        setMicError(null)
        setStatus({ message: 'Micrófono abierto en la pista de voz.', kind: 'ok' })
      })
      .catch((err: unknown) => {
        setMicError(
          `No se pudo abrir el micrófono: ${String(err)}. Revisa el permiso del navegador.` ,
        )
        setStatus({ message: 'Permiso de micrófono denegado.', kind: 'error' })
      })
  }, [micTrackId])

  /** Replace the voice track chain with a pad preset. */
  const onApplyVoicePreset = useCallback(
    (padId: string, name: string, chain: { type: EffectId; params: Record<string, number> }[]) => {
      const active = engineRef.current
      const trackId = micTrackId
      if (!active || !trackId) return

      const track = projectRef.current.tracks.find((t) => t.id === trackId)
      if (!track) return

      // Rebuild from scratch: the browser cannot reliably unpatch in place.
      for (const device of track.devices) active.removeEffect(trackId, device.id)
      const instances = chain.map((entry) => {
        const instance = active.addEffect(trackId, entry.type)
        for (const [paramId, value] of Object.entries(entry.params)) {
          active.setEffectParam(trackId, instance.id, paramId, value)
          instance.params[paramId] = value
        }
        return instance
      })

      setProject((prev) => ({
        ...prev,
        tracks: prev.tracks.map((t) => (t.id === trackId ? { ...t, devices: instances } : t)),
      }))
      setActiveVoicePad(padId)
      setStatus({ message: `Preset "${name}" aplicado a la voz.`, kind: 'ok' })
    },
    [micTrackId],
  )

  const onClearVoiceChain = useCallback(() => {
    const active = engineRef.current
    const trackId = micTrackId
    if (!active || !trackId) return
    const track = projectRef.current.tracks.find((t) => t.id === trackId)
    for (const device of track?.devices ?? []) active.removeEffect(trackId, device.id)
    setProject((prev) => ({
      ...prev,
      tracks: prev.tracks.map((t) => (t.id === trackId ? { ...t, devices: [] } : t)),
    }))
    setActiveVoicePad(null)
  }, [micTrackId])


  // ---- keyboard ---------------------------------------------------------
// ---- device rack -------------------------------------------------------

  const onAddEffect = useCallback((trackId: TrackId, type: EffectId) => {
    const instance = engineRef.current?.addEffect(trackId, type)
    if (!instance) return
    setProject((prev) => ({
      ...prev,
      tracks: prev.tracks.map((track) =>
        track.id === trackId
          ? { ...track, devices: [...(track.devices ?? []), instance] }
          : track,
      ),
    }))
    setStatus({ message: `${EFFECTS[type].name} añadido a la pista.`, kind: 'ok' })
  }, [])

  const onRemoveEffect = useCallback((trackId: TrackId, effectId: string) => {
    engineRef.current?.removeEffect(trackId, effectId)
    setProject((prev) => ({
      ...prev,
      tracks: prev.tracks.map((track) =>
        track.id === trackId
          ? { ...track, devices: (track.devices ?? []).filter((d) => d.id !== effectId) }
          : track,
      ),
    }))
  }, [])

  const onEffectParam = useCallback(
    (trackId: TrackId, effectId: string, paramId: string, value: number) => {
      engineRef.current?.setEffectParam(trackId, effectId, paramId, value)
      setProject((prev) => ({
        ...prev,
        tracks: prev.tracks.map((track) => {
          if (track.id !== trackId) return track
          return {
            ...track,
            devices: (track.devices ?? []).map((device) =>
              device.id === effectId
                ? { ...device, params: { ...device.params, [paramId]: value } }
                : device,
            ),
          }
        }),
      }))
    },
    [],
  )

  const onEffectToggle = useCallback((trackId: TrackId, effectId: string, enabled: boolean) => {
    engineRef.current?.setEffectEnabled(trackId, effectId, enabled)
    setProject((prev) => ({
      ...prev,
      tracks: prev.tracks.map((track) =>
        track.id === trackId
          ? {
              ...track,
              devices: (track.devices ?? []).map((device) =>
                device.id === effectId ? { ...device, enabled } : device,
              ),
            }
          : track,
      ),
    }))
  }, [])

  const onEffectMove = useCallback((trackId: TrackId, effectId: string, delta: number) => {
    engineRef.current?.moveEffect(trackId, effectId, delta)
    setProject((prev) => ({
      ...prev,
      tracks: prev.tracks.map((track) => {
        if (track.id !== trackId) return track
        const devices = [...(track.devices ?? [])]
        const index = devices.findIndex((d) => d.id === effectId)
        const target = Math.min(devices.length - 1, Math.max(0, index + delta))
        if (index < 0 || index === target) return track
        const [entry] = devices.splice(index, 1)
        if (!entry) return track
        devices.splice(target, 0, entry)
        return { ...track, devices }
      }),
    }))
  }, [])


  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      const target = event.target
      if (target instanceof HTMLElement) {
        const tag = target.tagName
        if (tag === 'INPUT' || tag === 'TEXTAREA' || target.isContentEditable) return
      }
      if (event.code === 'Space') {
        event.preventDefault()
        togglePlay()
        return
      }
      if (event.key === 'Enter') {
        event.preventDefault()
        launchNextScene()
        return
      }
      // Plain Tab swaps the two main views. Shift+Tab still moves focus.
      if (event.key === 'Tab' && !event.shiftKey && !event.altKey && !event.ctrlKey && !event.metaKey) {
        event.preventDefault()
        setView((current) => (current === 'arrangement' ? 'session' : current === 'session' ? 'arrangement' : 'session'))
        return
      }
      if (event.key === 'Delete' || event.key === 'Backspace') {
        if (selectedArrangementId) {
          event.preventDefault()
          onRemoveArrangement(selectedArrangementId)
          return
        }
        if (activeClip && activeClip.slotIndex >= 0) {
          event.preventDefault()
          onClearClip(activeClip.trackId, activeClip.slotIndex)
        }
      }
      // Deshacer / rehacer
      if (event.ctrlKey && !event.shiftKey && !event.altKey && !event.metaKey) {
        if (event.key === 'z' || event.key === 'Z') {
          event.preventDefault()
          undo()
          return
        }
        if (event.key === 'y' || event.key === 'Y') {
          event.preventDefault()
          redo()
          return
        }
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [
    togglePlay,
    launchNextScene,
    selectedArrangementId,
    onRemoveArrangement,
    activeClip,
    onClearClip,
    undo,
    redo,
  ])

  // ---- render -----------------------------------------------------------

  const selectedTrack =
    project.tracks.find((t) => t.id === selectedTrackId) ?? project.tracks[0] ?? null
  const edited = activeClip ? findSlotById(project, activeClip.clip.id) : null
  const rackTrackId = detailOpen && detailTab === 'devices' ? (selectedTrack?.id ?? null) : null

  const openDevices = (trackId: TrackId): void => {
    selectTrack(trackId)
    setDetailTab('devices')
    setDetailOpen(true)
  }

  const statusClass = useMemo(() => {
    if (status.kind === 'error') return 'statusbar__msg statusbar__msg--error'
    if (status.kind === 'ok') return 'statusbar__msg statusbar__msg--ok'
    return 'statusbar__msg'
  }, [status.kind])

  const stage = !engine ? (
    <div className="empty">
      <h2>Cargando DooDooDaw…</h2>
      <p>Preparando el motor de audio del prototipo.</p>
    </div>
  ) : view === 'arrangement' ? (
    <ArrangementView
      project={project}
      snapshot={snapshot}
      selectedId={selectedArrangementId}
      pxPerBeat={pxPerBeat}
      onZoom={setPxPerBeat}
      onMove={onMoveArrangement}
      onResize={onResizeArrangement}
      onSelect={setSelectedArrangementId}
      onRemove={onRemoveArrangement}
      onDuplicate={onDuplicateArrangement}
      onAppendFromTrack={onAppendFromTrack}
      onSelectTrack={selectTrack}
    />
  ) : view === 'pads' ? (
    <PadsView
      project={project}
      engine={engine}
      activeClip={activeClip}
      onAssign={onAssignPad}
      onPresetChange={onPadPresetChange}
      recording={recording}
      recordedSeconds={recordedSeconds}
      onToggleRecord={toggleRecording}
    />
  ) : (
    <SessionView
      project={project}
      engine={engine}
      clipStates={clipStates}
      activeScene={activeScene}
      selectedTrackId={selectedTrack?.id ?? null}
      rackTrackId={rackTrackId}
      onSelectTrack={selectTrack}
      onLaunchClip={launchClip}
      onStopClip={stopClip}
      onStopTrack={stopTrack}
      onCreateClip={onCreateClip}
      onEditClip={onEditClip}
      onMoveClip={onMoveClip}
      onCopyClip={onCopyClip}
      onDeleteTrack={onDeleteTrack}
      onAddTrack={onAddTrack}
      onAddScene={onAddScene}
      onDeleteScene={onDeleteScene}
      onRenameScene={onRenameScene}
      selectedClipId={activeClip?.clip.id ?? null}
      onLaunchScene={launchScene}
      onRenameTrack={onRenameTrack}
      onVolume={onVolume}
      onPan={onPan}
      onToggle={onToggle}
      onOpenRack={openDevices}
    />
  )

  return (
    <div className="app">
      <TransportBar
        snapshot={snapshot}
        engine={engine}
        projectName={project.name}
        bpm={project.bpm}
        masterVolume={project.masterVolume}
        metronomeEnabled={metronomeEnabled}
        beatsPerBar={project.timeSignature[0]}
        view={view}
        browserOpen={browserOpen}
        detailOpen={detailOpen}
        canUndo={undoIndex > 0}
        canRedo={undoIndex < undoHistory.length - 1}
        onUndo={undo}
        onRedo={redo}
        onViewChange={setView}
        onToggleBrowser={() => setBrowserOpen((open) => !open)}
        onToggleDetail={() => setDetailOpen((open) => !open)}
        onTogglePlay={togglePlay}
        onStop={stopAll}
        onBpmChange={onBpmChange}
        onMasterVolume={onMasterVolume}
        onToggleMetronome={onToggleMetronome}
        onNew={onNew}
        onOpen={onOpen}
        onSave={onSave}
        onSaveAs={onSaveAs}
        onLoadExample={onLoadExample}
        onImportAudio={onImportAudio}
      />

      <ScaleBar scale={project.scale} onChange={onScaleChange} />

      <div className="workspace">
        {browserOpen ? (
          <aside className={`browser${browserOpen ? ' open' : ''}`} aria-label="Navegador">
            <LibraryView
              project={project}
              targetTrackId={libraryTargetTrackId ?? selectedTrack?.id ?? null}
              onTargetTrackChange={setLibraryTargetTrackId}
              onPlace={onPlaceVoice}
              onPreview={onPreviewVoice}
              recordedAssets={recordedAssets}
              onLoadRecorded={onLoadRecorded}
              onExportWav={onExportWav}
            />
          </aside>
        ) : null}

        <div className="stagecol">
          <div className="stage">{stage}</div>

          {detailOpen ? (
            <section className={`detail${detailOpen ? ' open' : ''}`} aria-label="Detalle de la pista">
              <div className="clipedit">
                {edited ? (
                  <>
                    <span className="clipedit__swatch" style={{ background: edited.clip.color }} />
                    <input
                      className="clipedit__name"
                      value={edited.clip.name}
                      spellCheck={false}
                      aria-label="Nombre del clip"
                      onChange={(event) => onClipName(edited.trackId, edited.slotIndex, event.target.value)}
                    />
                    <span className="clipedit__len">
                      {formatBars(edited.clip.lengthBeats, project.timeSignature[0])}
                    </span>
                    <button
                      type="button"
                      className="btn btn--icon"
                      title="Un compás menos"
                      onClick={() =>
                        onClipBars(
                          edited.trackId,
                          edited.slotIndex,
                          Math.max(1, Math.round(edited.clip.lengthBeats / project.timeSignature[0]) - 1),
                        )
                      }
                    >
                      −
                    </button>
                    <button
                      type="button"
                      className="btn btn--icon"
                      title="Un compás más"
                      onClick={() =>
                        onClipBars(
                          edited.trackId,
                          edited.slotIndex,
                          Math.round(edited.clip.lengthBeats / project.timeSignature[0]) + 1,
                        )
                      }
                    >
                      +
                    </button>
                  </>
                ) : (
                  <span className="clipedit__empty">
                    Clic en un clip para editarlo. Doble clic en una ranura vacía crea uno de un compás. Arrastra un clip para moverlo.
                  </span>
                )}
              </div>
              <div className="detail__tabs" role="tablist" aria-label="Detalle">
                <button
                  type="button"
                  role="tab"
                  aria-selected={detailTab === 'notes'}
                  className={`viewtab${detailTab === 'notes' ? ' is-on' : ''}`}
                  onClick={() => setDetailTab('notes')}
                >
                  Notas
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={detailTab === 'devices'}
                  className={`viewtab${detailTab === 'devices' ? ' is-on' : ''}`}
                  onClick={() => setDetailTab('devices')}
                >
                  Dispositivos
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={detailTab === 'voice'}
                  className={`viewtab${detailTab === 'voice' ? ' is-on' : ''}`}
                  onClick={() => setDetailTab('voice')}
                >
                  Voz
                </button>
                <span className="detail__track">{selectedTrack?.name ?? 'Sin pista'}</span>
              </div>
              <div className="detail__body">
                {detailTab === 'notes' ? (
                  <SequencerView
                    project={project}
                    playingSteps={playingSteps}
                    focusTrackId={selectedTrack?.id ?? null}
                    onAdd={onAddSequencer}
                    onRemove={onRemoveSequencer}
                    onToggle={onToggleSequencer}
                    onStep={onToggleStep}
                    onStepVelocity={onStepVelocity}
                    onCycleNote={onCycleStepNote}
                    onVoice={onSequencerVoice}
                    onUseOsc={onUseOsc}
                    onOsc={onOscPatch}
                    onAuditionOsc={onAuditionOsc}
                    onMode={onSequencerMode}
                    onArpMode={onArpMode}
                    onArpRate={onArpRate}
                    onPreview={onPreviewStep}
                  />
                ) : null}
                {detailTab === 'devices' && selectedTrack ? (
                  <DeviceRack
                    track={selectedTrack}
                    onClose={() => setDetailTab('notes')}
                    onAdd={onAddEffect}
                    onRemove={onRemoveEffect}
                    onParam={onEffectParam}
                    onToggle={onEffectToggle}
                    onMove={onEffectMove}
                  />
                ) : null}
                {detailTab === 'voice' && engine ? (
                  <VoicePad
                    project={project}
                    engine={engine}
                    trackId={micTrackId ?? selectedTrack?.id ?? null}
                    micOpen={micOpen}
                    micError={micError}
                    onSelectTrack={setMicTrackId}
                    onToggleMic={onToggleMic}
                    onApplyPreset={(name, chain) => {
                      const padId = name.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
                      onApplyVoicePreset(padId, name, chain)
                    }}
                    onClearChain={onClearVoiceChain}
                    activePad={activeVoicePad}
                  />
                ) : null}
              </div>
            </section>
          ) : null}
        </div>
      </div>

      <div className="statusbar">
        <span className={statusClass}>{status.message}</span>
        {activeClip ? <span>clip: {activeClip.clip.name}</span> : null}
        <span>{project.tracks.length} pistas</span>
        <span>{project.scenes.length} escenas</span>
        <span>{Object.keys(project.assets).length} audios</span>
        <span>{snapshot.playing ? '▶ en marcha' : '■ parado'}</span>
      </div>
    </div>
  )
}

// ---- helpers ------------------------------------------------------------

/** Index of the first empty slot, or the row length when it is full. */
function firstFreeSlot(row: (Clip | null | undefined)[]): number {
  const index = row.findIndex((c) => c === null || c === undefined)
  return index >= 0 ? index : row.length
}

/** Drums sit on short slots, tonal voices need room to breathe. */
function makeVoiceClip(voice: SynthVoice, color: string, beatsPerBar: number): Clip {
  const isDrum = VOICE_CATEGORY[voice] === 'percussion'
  return {
    id: createId(),
    name: VOICE_LABELS[voice],
    color,
    lengthBeats: isDrum ? beatsPerBar : beatsPerBar * 2,
    content: { kind: 'synth', voice },
  }
}

/**
 * Put a captured loop into the project.
 *
 * It goes into a dedicated "Grabaciones" track and onto the first free pad, so
 * a performer can capture a loop and immediately hit it back without touching
 * any menus.
 */
function placeRecordedLoop(
  project: Project,
  asset: AudioAsset,
): { project: Project; location: ClipLocation } {
  const clip: Clip = {
    id: createId(),
    name: asset.name,
    color: '#e8836a',
    lengthBeats: snapToBars(
      beatsForDuration(asset.durationSeconds, project.bpm),
      project.timeSignature[0],
    ),
    content: { kind: 'audio', assetId: asset.id },
  }

  let tracks = project.tracks
  const slots = { ...project.slots }

  let targetId: TrackId
  const existing = tracks.find((t) => t.name === RECORDED_TRACK_NAME)
  if (existing) {
    targetId = existing.id
  } else {
    targetId = createId()
    tracks = [
      ...tracks,
      {
        id: targetId,
        name: RECORDED_TRACK_NAME,
        type: 'audio',
        color: clip.color,
        mixer: { volume: 0.9, pan: 0, muted: false, solo: false, armed: false },
        devices: [],
        sequencer: null,
      },
    ]
    slots[targetId] = []
  }

  const row = [...(slots[targetId] ?? [])]
  const index = firstFreeSlot(row)
  if (index === row.length) row.push(clip)
  else row[index] = clip
  slots[targetId] = row

  // Light up the first pad that has nothing on it.
  const freePadIndex = project.pads.pads.findIndex((pad) => pad.clipId === null)
  let pads = project.pads
  if (freePadIndex >= 0) {
    const nextPads = [...pads.pads]
    const pad = nextPads[freePadIndex]
    if (pad) {
      nextPads[freePadIndex] = {
        ...pad,
        clipId: clip.id,
        trackId: targetId,
        name: clip.name,
        color: clip.color,
      }
    }
    pads = { ...pads, pads: nextPads }
  }

  return {
    project: { ...project, tracks, slots, pads, assets: { ...project.assets, [asset.id]: asset } },
    location: { trackId: targetId, clip, slotIndex: index },
  }
}

const RECORDED_TRACK_NAME = 'Grabaciones'

function findSlotById(
  project: Project,
  clipId: string,
): { trackId: TrackId; slotIndex: number; clip: Clip } | null {
  for (const track of project.tracks) {
    const row = project.slots[track.id] ?? []
    const slotIndex = row.findIndex((clip) => clip?.id === clipId)
    const clip = slotIndex >= 0 ? row[slotIndex] : null
    if (clip && slotIndex >= 0) return { trackId: track.id, slotIndex, clip }
  }
  return null
}

function replaceSlot(
  project: Project,
  trackId: TrackId,
  slotIndex: number,
  patch: (clip: Clip) => Clip,
): Project {
  const row = [...(project.slots[trackId] ?? [])]
  const clip = row[slotIndex]
  if (!clip) return project
  row[slotIndex] = patch(clip)
  return { ...project, slots: { ...project.slots, [trackId]: row } }
}

function voiceOnTrack(project: Project, trackId: TrackId): SynthVoice {
  const track = project.tracks.find((item) => item.id === trackId)
  for (const clip of project.slots[trackId] ?? []) {
    if (clip?.content.kind === 'synth') return clip.content.voice
  }
  return track?.type === 'instrument' ? 'pluck' : 'kick'
}

function locateSlot(project: Project, trackId: TrackId, slotIndex: number): ClipLocation | null {
  const clip = project.slots[trackId]?.[slotIndex]
  return clip ? { trackId, clip, slotIndex } : null
}

/**
 * Add an audio clip to the first audio track, creating a new track when every
 * audio lane is full. Returns the project unchanged if nothing fits.
 */
function withNewClip(project: Project, asset: AudioAsset, lengthBeats: number): Project {
  const clip = {
    id: createId(),
    name: asset.name,
    color: '#68c8a8',
    lengthBeats,
    content: { kind: 'audio' as const, assetId: asset.id },
  }
  const assets: Record<string, AudioAsset> = { ...project.assets, [asset.id]: asset }
  const audioTracks = project.tracks.filter((t) => t.type === 'audio')

  for (const track of audioTracks) {
    const row = [...(project.slots[track.id] ?? [])]
    const freeIndex = row.findIndex((c) => c === null || c === undefined)
    if (freeIndex >= 0) {
      row[freeIndex] = clip
      return { ...project, slots: { ...project.slots, [track.id]: row }, assets }
    }
  }

  const trackId = createId()
  const track: Track = {
    id: trackId,
    name: `Audio ${project.tracks.length + 1}`,
    type: 'audio',
    color: '#68c8a8',
    mixer: { volume: 0.8, pan: 0, muted: false, solo: false, armed: false },
        sequencer: null,
    devices: [],
  }
  const row = new Array<typeof clip | null>(project.scenes.length).fill(null)
  row[0] = clip
  return {
    ...project,
    tracks: [...project.tracks, track],
    slots: { ...project.slots, [trackId]: row },
    assets,
  }
}
