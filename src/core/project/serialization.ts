/**
 * DooDooDaw - Project persistence.
 *
 * Projects are plain JSON so they are inspectable, diffable and easy to move
 * between machines. Validation on load is deliberately strict: a corrupt
 * project should fail loudly rather than silently produce a broken session.
 */

import { EFFECTS, defaultParams } from '../audio/effects'
import { sanitizeOscPatch } from '../audio/oscillator'
import { ARP_MODES, VOICE_LABELS, type ArpMode } from '../types'
import { createEmptyProject } from './starterProject'
import {
  DEFAULT_MASTER_VOLUME,
  SCALES,
  SCHEMA_VERSION,
  createId,
  createPadGrid,
  defaultScale,
  type ArrangementClip,
  type AssetId,
  type AudioAsset,
  type AutomationLane,
  type AutomationPoint,
  type Clip,
  type EffectId,
  type EffectInstance,
  type MidiMapping,
  type PadGrid,
  type PadMapping,
  type PluginInstance,
  type Project,
  type ProjectSnapshot,
  type RenderSettings,
  type ScaleName,
  type ScaleSettings,
  type Scene,
  type SendRouting,
  type SynthVoice,
  type TimeSignatureChange,
  type Track,
  type TrackId,
  type TrackGroup,
  type TrackSequencer,
  type WarpMarker,
} from '../types'

const STORAGE_KEY = 'ddd.project.v1'

export class ProjectFormatError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'ProjectFormatError'
  }
}

// ---- serialise ----------------------------------------------------------

export function serializeProject(project: Project): string {
  return JSON.stringify(project, null, 2)
}

// ---- deserialise --------------------------------------------------------

/**
 * Parse and validate a project. Throws ProjectFormatError with a specific
 * message rather than returning a half-built object.
 */
export function deserializeProject(json: string): Project {
  let raw: unknown
  try {
    raw = JSON.parse(json)
  } catch (err) {
    throw new ProjectFormatError(`El archivo no es JSON válido: ${String(err)}`)
  }

  if (!isRecord(raw)) throw new ProjectFormatError('La raíz del proyecto no es un objeto.')

  const version = raw['schemaVersion']
  if (typeof version !== 'number') {
    throw new ProjectFormatError('Falta "schemaVersion".')
  }
  if (version > SCHEMA_VERSION) {
    throw new ProjectFormatError(
      `El proyecto usa el esquema v${version} y esta versión de DDD entiende hasta v${SCHEMA_VERSION}.`,
    )
  }

  const bpm = raw['bpm']
  if (typeof bpm !== 'number' || bpm <= 0 || bpm > 999) {
    throw new ProjectFormatError('"bpm" debe ser un número entre 1 y 999.')
  }

  const name = raw['name']
  if (typeof name !== 'string' || name.length === 0) {
    throw new ProjectFormatError('"name" debe ser una cadena no vacía.')
  }

  const timeSignature = raw['timeSignature']
  if (
    !Array.isArray(timeSignature) ||
    timeSignature.length !== 2 ||
    typeof timeSignature[0] !== 'number' ||
    typeof timeSignature[1] !== 'number'
  ) {
    throw new ProjectFormatError('"timeSignature" debe ser [numerador, denominador].')
  }

  const rawTracks = raw['tracks']
  if (!Array.isArray(rawTracks) || rawTracks.length === 0) {
    throw new ProjectFormatError('El proyecto necesita al menos una pista.')
  }

  const tracks: Track[] = rawTracks.map((t, i) => parseTrack(t, i))

  const rawScenes = raw['scenes']
  const scenes: Scene[] = Array.isArray(rawScenes) && rawScenes.length > 0
    ? rawScenes.map((s, i) => parseScene(s, i))
    : [parseScene({ name: 'Escena 1' }, 0)]

  const rawSlots = raw['slots']
  const slots: Record<TrackId, (Clip | null)[]> = {}
  for (const track of tracks) {
    const row = isRecord(rawSlots) ? rawSlots[track.id] : undefined
    slots[track.id] = scenes.map((_, slotIndex) => {
      const cell = Array.isArray(row) ? row[slotIndex] : undefined
      return cell === undefined || cell === null ? null : parseClip(cell, slotIndex)
    })
  }

  return {
    schemaVersion: SCHEMA_VERSION,
    name,
    bpm,
    timeSignature: [timeSignature[0], timeSignature[1]],
    tracks,
    scenes,
    slots,
    assets: parseAssets(raw['assets']),
    arrangement: parseArrangement(raw['arrangement']),
    pads: parsePads(raw['pads']),
    scale: parseScale(raw['scale']),
    masterVolume: clamp(numOr(raw['masterVolume'], DEFAULT_MASTER_VOLUME), 0, 2),
    masterDevices: parseDevices(raw['masterDevices']),
    returnTracks: parseStringArray(raw['returnTracks']),
    sends: parseSends(raw['sends']),
    groups: parseGroups(raw['groups']),
    tempoAutomation: parseAutomationPoints(raw['tempoAutomation']),
    timeSignatureChanges: parseTimeSignatureChanges(raw['timeSignatureChanges']),
    markers: parseMarkers(raw['markers']),
    undoHistory: parseUndoHistory(raw['undoHistory']),
    automation: parseAutomation(raw['automation']),
    midiMappings: parseMidiMappings(raw['midiMappings']),
    plugins: parsePlugins(raw['plugins']),
    renderSettings: parseRenderSettings(raw['renderSettings']),
  }
}

// ---- phase 1.5 additions ------------------------------------------------

function parseAssets(value: unknown): Record<AssetId, AudioAsset> {
  const out: Record<AssetId, AudioAsset> = {}
  if (!isRecord(value)) return out
  for (const [id, entry] of Object.entries(value)) {
    if (!isRecord(entry)) continue
    const peaks = Array.isArray(entry['peaks'])
      ? entry['peaks'].filter((p): p is number => typeof p === 'number' && Number.isFinite(p))
      : []
    out[id] = {
      id,
      name: typeof entry['name'] === 'string' ? entry['name'] : id,
      durationSeconds: numOr(entry['durationSeconds'], 0),
      sampleRate: numOr(entry['sampleRate'], 44100),
      channels: numOr(entry['channels'], 2),
      peaks,
      filePath: typeof entry['filePath'] === 'string' ? entry['filePath'] : undefined,
      fileLastModified: typeof entry['fileLastModified'] === 'number' ? entry['fileLastModified'] : undefined,
    }
  }
  return out
}

function parseDevices(value: unknown): EffectInstance[] {
  if (!Array.isArray(value)) return []
  const out: EffectInstance[] = []
  for (const entry of value) {
    if (!isRecord(entry)) continue
    const type = entry['type']
    if (typeof type !== 'string' || !(type in EFFECTS)) continue
    const effectId = type as EffectId
    const rawParams = isRecord(entry['params']) ? entry['params'] : {}
    const params = defaultParams(effectId)
    for (const spec of EFFECTS[effectId].params) {
      const raw = rawParams[spec.id]
      if (typeof raw === 'number' && Number.isFinite(raw)) {
        params[spec.id] = Math.min(spec.max, Math.max(spec.min, raw))
      }
    }
    out.push({
      id: typeof entry['id'] === 'string' ? entry['id'] : createId(),
      type: effectId,
      enabled: entry['enabled'] !== false,
      params,
      folded: entry['folded'] === true,
    })
  }
  return out
}

function parseArrangement(value: unknown): ArrangementClip[] {
  if (!Array.isArray(value)) return []
  const out: ArrangementClip[] = []
  for (const entry of value) {
    if (!isRecord(entry)) continue
    const trackId = entry['trackId']
    const clipId = entry['clipId']
    if (typeof trackId !== 'string' || typeof clipId !== 'string') continue
    out.push({
      id: typeof entry['id'] === 'string' ? entry['id'] : createId(),
      trackId,
      clipId,
      startBeat: Math.max(0, numOr(entry['startBeat'], 0)),
      lengthBeats: Math.max(0.25, numOr(entry['lengthBeats'], 4)),
      gain: clamp(numOr(entry['gain'], 1), 0, 2),
      muted: entry['muted'] === true,
    })
  }
  return out
}

function parsePads(value: unknown): PadGrid {
  const fallback = createPadGrid('8x8')
  if (!isRecord(value)) return fallback
  const rows = clamp(Math.round(numOr(value['rows'], fallback.rows)), 1, 16)
  const cols = clamp(Math.round(numOr(value['cols'], fallback.cols)), 1, 16)
  const rawPads = Array.isArray(value['pads']) ? value['pads'] : []
  const pads: PadMapping[] = Array.from({ length: rows * cols }, (_, i) => {
    const entry = isRecord(rawPads[i]) ? rawPads[i] : undefined
    return {
      id: typeof entry?.['id'] === 'string' ? entry['id'] : createId(),
      name: typeof entry?.['name'] === 'string' ? entry['name'] : '',
      color: typeof entry?.['color'] === 'string' ? entry['color'] : '#2b2b2b',
      clipId: typeof entry?.['clipId'] === 'string' ? entry['clipId'] : null,
      trackId: typeof entry?.['trackId'] === 'string' ? entry['trackId'] : null,
      velocity: clamp(numOr(entry?.['velocity'], 1), 0, 1),
    }
  })
  return { rows, cols, pads }
}

function parseScale(value: unknown): ScaleSettings {
  const base = defaultScale()
  if (!isRecord(value)) return base
  const scaleName = value['scale']
  return {
    root: clamp(Math.round(numOr(value['root'], base.root)), 0, 11),
    scale:
      typeof scaleName === 'string' && scaleName in SCALES
        ? (scaleName as ScaleName)
        : base.scale,
    octave: clamp(Math.round(numOr(value['octave'], base.octave)), 0, 9),
    gridBeats: clamp(numOr(value['gridBeats'], base.gridBeats), 0.0625, 16),
  }
}

function parseTrack(value: unknown, index: number): Track {
  if (!isRecord(value)) throw new ProjectFormatError(`La pista ${index + 1} no es un objeto.`)
  const id = value['id']
  if (typeof id !== 'string' || id.length === 0) {
    throw new ProjectFormatError(`La pista ${index + 1} no tiene "id".`)
  }
  const name = value['name']
  if (typeof name !== 'string' || name.length === 0) {
    throw new ProjectFormatError(`La pista ${index + 1} no tiene "name" válido.`)
  }
  const rawMixer = isRecord(value['mixer']) ? value['mixer'] : {}
  const volume = numOr(rawMixer['volume'], 0.8)
  const pan = numOr(rawMixer['pan'], 0)

  const rawSends = isRecord(rawMixer['sends']) ? rawMixer['sends'] : {}
  const sends: Record<string, number> = {}
  for (const [k, v] of Object.entries(rawSends)) {
    if (typeof v === 'number' && Number.isFinite(v)) {
      sends[k] = clamp(v, 0, 1)
    }
  }

  return {
    id,
    name,
    type: (value['type'] as Track['type']) ?? 'instrument',
    color: typeof value['color'] === 'string' ? value['color'] : '#8a8f99',
    icon: typeof value['icon'] === 'string' ? value['icon'] : undefined,
    mixer: {
      volume: clamp(volume, 0, 2),
      pan: clamp(pan, -1, 1),
      muted: rawMixer['muted'] === true,
      solo: rawMixer['solo'] === true,
      armed: rawMixer['armed'] === true,
      sends,
      mono: rawMixer['mono'] === true,
      phaseInvert: rawMixer['phaseInvert'] === true,
      inputMonitor: rawMixer['inputMonitor'] === 'on' ? 'on' : rawMixer['inputMonitor'] === 'auto' ? 'auto' : 'off',
    },
    devices: parseDevices(value['devices']),
    sequencer: parseSequencer(value['sequencer']),
    groupId: typeof value['groupId'] === 'string' ? value['groupId'] : null,
    outputTo: typeof value['outputTo'] === 'string' ? value['outputTo'] : null,
    clipColors: isRecord(value['clipColors']) ? value['clipColors'] as Record<number, string> : {},
  }
}

function parseSequencer(value: unknown): TrackSequencer | null {
  if (!isRecord(value)) return null
  const rawSteps = Array.isArray(value['steps']) ? value['steps'] : []
  const voice = value['voice']
  return {
    enabled: value['enabled'] === true,
    voice: (typeof voice === 'string' && voice in VOICE_LABELS ? voice : 'kick') as SynthVoice,
    source: value['source'] === 'osc' ? 'osc' : 'library',
    osc: sanitizeOscPatch(value['osc']),
    mode: value['mode'] === 'note' ? 'note' : 'drum',
    arp: isRecord(value['arp'])
      ? {
          mode: ARP_MODES.includes(value['arp']['mode'] as ArpMode)
            ? (value['arp']['mode'] as ArpMode)
            : 'off',
          rate: clamp(Math.round(numOr(value['arp']['rate'], 1)), 1, 8),
        }
      : { mode: 'off' as ArpMode, rate: 1 },
    steps: rawSteps.map((entry) => {
      const step = isRecord(entry) ? entry : {}
      return {
        on: step['on'] === true,
        note: clamp(Math.round(numOr(step['note'], 0)), -36, 36),
        velocity: clamp(numOr(step['velocity'], 0.9), 0, 1),
      }
    }),
  }
}

function parseScene(value: unknown, index: number): Scene {
  if (!isRecord(value)) throw new ProjectFormatError(`La escena ${index + 1} no es un objeto.`)
  const id = value['id']
  const name = value['name']
  return {
    id: typeof id === 'string' && id.length > 0 ? id : `scene-${index}`,
    name: typeof name === 'string' && name.length > 0 ? name : `Escena ${index + 1}`,
    color: typeof value['color'] === 'string' ? value['color'] : undefined,
    tempoOverride: typeof value['tempoOverride'] === 'number' ? value['tempoOverride'] : undefined,
    timeSignatureOverride: Array.isArray(value['timeSignatureOverride']) && value['timeSignatureOverride'].length === 2
      ? [value['timeSignatureOverride'][0] as number, value['timeSignatureOverride'][1] as number]
      : null,
  }
}

function parseClip(value: unknown, index: number): Clip {
  if (!isRecord(value)) throw new ProjectFormatError(`El clip ${index + 1} no es un objeto.`)
  const content = isRecord(value['content']) ? value['content'] : { kind: 'synth', voice: 'pad' }
  return {
    id: typeof value['id'] === 'string' && value['id'].length > 0 ? value['id'] : `clip-${index}`,
    name: typeof value['name'] === 'string' ? value['name'] : 'Clip',
    color: typeof value['color'] === 'string' ? value['color'] : '#6aa8e8',
    lengthBeats: clamp(numOr(value['lengthBeats'], 4), 0.25, 64),
    fadeInSec: clamp(numOr(value['fadeInSec'], 0), 0, 10),
    fadeOutSec: clamp(numOr(value['fadeOutSec'], 0), 0, 10),
    gain: clamp(numOr(value['gain'], 1), 0, 2),
    warpMarkers: parseWarpMarkers(value['warpMarkers']),
    loopStart: typeof value['loopStart'] === 'number' ? value['loopStart'] : undefined,
    loopEnd: typeof value['loopEnd'] === 'number' ? value['loopEnd'] : undefined,
    reverse: value['reverse'] === true,
    content: content['kind'] === 'audio'
      ? { kind: 'audio', assetId: String(content['assetId'] ?? '') }
      : content['kind'] === 'midi'
        ? {
            kind: 'midi',
            notes: parseMidiNotes(content['notes']),
            chordMode: content['chordMode'] === true,
          }
        : { kind: 'synth', voice: (content['voice'] as SynthVoice) ?? 'pad' },
  }
}

function parseMidiNotes(value: unknown): { id: string; pitch: number; startBeat: number; lengthBeats: number; velocity: number; muted: boolean }[] {
  if (!Array.isArray(value)) return []
  return value.map((n, i) => {
    if (!isRecord(n)) return { id: `note-${i}`, pitch: 60, startBeat: 0, lengthBeats: 1, velocity: 0.9, muted: false }
    return {
      id: typeof n['id'] === 'string' ? n['id'] : `note-${i}`,
      pitch: clamp(Math.round(numOr(n['pitch'], 60)), 0, 127),
      startBeat: Math.max(0, numOr(n['startBeat'], 0)),
      lengthBeats: Math.max(0.125, numOr(n['lengthBeats'], 1)),
      velocity: clamp(numOr(n['velocity'], 0.9), 0, 1),
      muted: n['muted'] === true,
    }
  })
}

function parseWarpMarkers(value: unknown): WarpMarker[] {
  if (!Array.isArray(value)) return []
  return value.map((m) => {
    if (!isRecord(m)) return { clipBeat: 0, sourceSeconds: 0 }
    return { clipBeat: Math.max(0, numOr(m['clipBeat'], 0)), sourceSeconds: Math.max(0, numOr(m['sourceSeconds'], 0)) }
  })
}

function parseUndoHistory(value: unknown): ProjectSnapshot[] {
  if (!Array.isArray(value)) return []
  return value.map((entry, i) => {
    if (!isRecord(entry)) return emptySnapshot(i)
    return {
      id: typeof entry['id'] === 'string' && entry['id'].length > 0 ? entry['id'] : createId(),
      name: typeof entry['name'] === 'string' ? entry['name'] : `Deshacer ${i + 1}`,
      timestamp: typeof entry['timestamp'] === 'number' ? entry['timestamp'] : Date.now(),
      project: createEmptyProject(),
    }
  })
}

function parseAutomation(value: unknown): AutomationLane[] {
  if (!Array.isArray(value)) return []
  return value.map((entry) => {
    if (!isRecord(entry)) return emptyAutomation()
    const rawPoints = Array.isArray(entry['points']) ? entry['points'] : []
    const points: AutomationPoint[] = rawPoints.map((p) => {
      if (!isRecord(p)) return { beat: 0, value: 0 }
      return {
        beat: Math.max(0, numOr(p['beat'], 0)),
        value: numOr(p['value'], 0),
      }
    })
    return {
      id: typeof entry['id'] === 'string' ? entry['id'] : createId(),
      trackId: typeof entry['trackId'] === 'string' ? entry['trackId'] : '',
      deviceId: typeof entry['deviceId'] === 'string' ? entry['deviceId'] : '',
      paramId: typeof entry['paramId'] === 'string' ? entry['paramId'] : '',
      points,
      curve: entry['curve'] === 'step' ? 'step' : entry['curve'] === 'smooth' ? 'smooth' : 'linear',
    }
  })
}

function parseAutomationPoints(value: unknown): AutomationPoint[] {
  if (!Array.isArray(value)) return []
  return value.map((p) => {
    if (!isRecord(p)) return { beat: 0, value: 120 }
    return { beat: Math.max(0, numOr(p['beat'], 0)), value: numOr(p['value'], 120) }
  })
}

function parseTimeSignatureChanges(value: unknown): TimeSignatureChange[] {
  if (!Array.isArray(value)) return []
  return value.map((c) => {
    if (!isRecord(c)) return { beat: 0, timeSignature: [4, 4] }
    const ts = Array.isArray(c['timeSignature']) && c['timeSignature'].length === 2
      ? ([c['timeSignature'][0] as number, c['timeSignature'][1] as number] as [number, number])
      : ([4, 4] as [number, number])
    return { beat: Math.max(0, numOr(c['beat'], 0)), timeSignature: ts }
  })
}

function parseMarkers(value: unknown): { id: string; name: string; beat: number; color: string }[] {
  if (!Array.isArray(value)) return []
  return value.map((m, i) => {
    if (!isRecord(m)) return { id: `marker-${i}`, name: `Marcador ${i + 1}`, beat: 0, color: '#7fb2ff' }
    return {
      id: typeof m['id'] === 'string' ? m['id'] : `marker-${i}`,
      name: typeof m['name'] === 'string' ? m['name'] : `Marcador ${i + 1}`,
      beat: Math.max(0, numOr(m['beat'], 0)),
      color: typeof m['color'] === 'string' ? m['color'] : '#7fb2ff',
    }
  })
}

function emptySnapshot(index: number): ProjectSnapshot {
  return {
    id: `snapshot-${index}`,
    name: `Deshacer ${index + 1}`,
    timestamp: Date.now(),
    project: createEmptyProject(),
  }
}

function emptyAutomation(): AutomationLane {
  return { id: createId(), trackId: '', deviceId: '', paramId: '', points: [], curve: 'linear' }
}

function parseStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  return value.filter((v): v is string => typeof v === 'string')
}

function parseSends(value: unknown): SendRouting[] {
  if (!Array.isArray(value)) return []
  return value.map((s) => {
    if (!isRecord(s)) return emptySend()
    return {
      id: typeof s['id'] === 'string' ? s['id'] : createId(),
      sourceTrackId: typeof s['sourceTrackId'] === 'string' ? s['sourceTrackId'] : '',
      returnTrackId: typeof s['returnTrackId'] === 'string' ? s['returnTrackId'] : '',
      amount: clamp(numOr(s['amount'], 0.2), 0, 1),
    }
  })
}

function emptySend(): SendRouting {
  return { id: createId(), sourceTrackId: '', returnTrackId: '', amount: 0.2 }
}

function parseGroups(value: unknown): TrackGroup[] {
  if (!Array.isArray(value)) return []
  return value.map((g) => {
    if (!isRecord(g)) return emptyGroup()
    const trackIds = Array.isArray(g['trackIds']) ? g['trackIds'].filter((t): t is string => typeof t === 'string') : []
    const gm = g['mixer'] as Record<string, unknown> | undefined
    return {
      id: typeof g['id'] === 'string' ? g['id'] : createId(),
      name: typeof g['name'] === 'string' ? g['name'] : 'Grupo',
      color: typeof g['color'] === 'string' ? g['color'] : '#8a8f99',
      trackIds,
      mixer: {
        volume: clamp(numOr(gm?.volume, 0.8), 0, 2),
        pan: clamp(numOr(gm?.pan, 0), -1, 1),
        muted: gm?.muted === true,
        solo: gm?.solo === true,
        armed: gm?.armed === true,
        sends: {},
        mono: false,
        phaseInvert: false,
        inputMonitor: 'off',
      },
      devices: parseDevices(g['devices']),
      collapsed: g['collapsed'] === true,
    }
  })
}

function emptyGroup(): TrackGroup {
  return {
    id: createId(),
    name: 'Grupo',
    color: '#8a8f99',
    trackIds: [],
    mixer: { volume: 0.8, pan: 0, muted: false, solo: false, armed: false, sends: {}, mono: false, phaseInvert: false, inputMonitor: 'off' },
    devices: [],
    collapsed: false,
  }
}

function parseMidiMappings(value: unknown): MidiMapping[] {
  if (!Array.isArray(value)) return []
  return value.map((m) => {
    if (!isRecord(m)) return emptyMidiMapping()
    return {
      id: typeof m['id'] === 'string' ? m['id'] : createId(),
      cc: clamp(Math.round(numOr(m['cc'], 0)), 0, 127),
      type: m['type'] === 'note' ? 'note' : m['type'] === 'pitchbend' ? 'pitchbend' : m['type'] === 'aftertouch' ? 'aftertouch' : 'cc',
      target: typeof m['target'] === 'string' ? m['target'] : '',
      min: numOr(m['min'], 0),
      max: numOr(m['max'], 127),
      enabled: m['enabled'] !== false,
      channel: clamp(Math.round(numOr(m['channel'], 0)), 0, 16),
    }
  })
}

function emptyMidiMapping(): MidiMapping {
  return { id: createId(), cc: 0, type: 'cc', target: '', min: 0, max: 127, enabled: true, channel: 0 }
}

function parsePlugins(value: unknown): PluginInstance[] {
  if (!Array.isArray(value)) return []
  return value.map((p) => {
    if (!isRecord(p)) return emptyPlugin()
    return {
      id: typeof p['id'] === 'string' ? p['id'] : createId(),
      format: p['format'] === 'clap' ? 'clap' : p['format'] === 'lv2' ? 'lv2' : 'vst3',
      path: typeof p['path'] === 'string' ? p['path'] : '',
      name: typeof p['name'] === 'string' ? p['name'] : 'Plugin',
      trackId: typeof p['trackId'] === 'string' ? p['trackId'] : null,
      state: isRecord(p['state']) ? p['state'] : {},
      editorOpen: p['editorOpen'] === true,
      crashed: p['crashed'] === true,
    }
  })
}

function emptyPlugin(): PluginInstance {
  return { id: createId(), format: 'vst3', path: '', name: 'Plugin', trackId: null, state: {}, editorOpen: false, crashed: false }
}

function parseRenderSettings(value: unknown): RenderSettings {
  const base = {
    mode: 'offline' as const,
    format: 'wav' as const,
    sampleRate: 44100,
    bitDepth: 24 as const,
    dither: true,
    normaliseDb: -1,
    stems: false,
    includeMaster: true,
    startBeat: 0,
    endBeat: null as number | null,
  }
  if (!isRecord(value)) return base
  return {
    mode: value['mode'] === 'realtime' ? 'realtime' : 'offline',
    format: value['format'] === 'mp3' ? 'mp3' : value['format'] === 'flac' ? 'flac' : value['format'] === 'ogg' ? 'ogg' : 'wav',
    sampleRate: numOr(value['sampleRate'], 44100),
    bitDepth: value['bitDepth'] === 16 ? 16 : value['bitDepth'] === 32 ? 32 : 24,
    dither: value['dither'] !== false,
    normaliseDb: typeof value['normaliseDb'] === 'number' ? value['normaliseDb'] : -1,
    stems: value['stems'] === true,
    includeMaster: value['includeMaster'] !== false,
    startBeat: Math.max(0, numOr(value['startBeat'], 0)),
    endBeat: typeof value['endBeat'] === 'number' ? value['endBeat'] : null,
  }
}

// ---- local storage ------------------------------------------------------

export function saveToLocalStorage(project: Project): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, serializeProject(project))
  } catch (err) {
    console.warn('[DDD] no se pudo guardar en localStorage', err)
  }
}

export function loadFromLocalStorage(): Project | null {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    return raw ? deserializeProject(raw) : null
  } catch (err) {
    console.warn('[DDD] el proyecto guardado en localStorage es inválido', err)
    return null
  }
}

export function clearLocalStorage(): void {
  try {
    window.localStorage.removeItem(STORAGE_KEY)
  } catch {
    // Nothing to clean up.
  }
}

// ---- file ---------------------------------------------------------------

export function downloadProject(project: Project): void {
  const blob = new Blob([serializeProject(project)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `${project.name.replace(/[^\w-]+/g, '_') || 'proyecto'}.ddd.json`
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  URL.revokeObjectURL(url)
}

export function pickProjectFile(): Promise<Project> {
  return new Promise((resolve, reject) => {
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = '.json,application/json'
    input.onchange = () => {
      const file = input.files?.[0]
      if (!file) {
        reject(new ProjectFormatError('No se seleccionó ningún archivo.'))
        return
      }
      const reader = new FileReader()
      reader.onload = () => {
        try {
          resolve(deserializeProject(String(reader.result ?? '')))
        } catch (err) {
          reject(err)
        }
      }
      reader.onerror = () => reject(new ProjectFormatError('No se pudo leer el archivo.'))
      reader.readAsText(file)
    }
    input.click()
  })
}

// ---- helpers ------------------------------------------------------------

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function numOr(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}
