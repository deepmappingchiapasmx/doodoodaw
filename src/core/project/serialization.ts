/**
 * DooDooDaw - Project persistence.
 *
 * Projects are plain JSON so they are inspectable, diffable and easy to move
 * between machines. Validation on load is deliberately strict: a corrupt
 * project should fail loudly rather than silently produce a broken session.
 */

import { EFFECTS, defaultParams } from '../audio/effects'
import { sanitizeOscPatch } from '../audio/oscillator'
import { ARP_MODES, VOICE_LABELS, isCellSize, type ArpMode } from '../types'
import {
  DEFAULT_CELL_SIZE,
  DEFAULT_MASTER_VOLUME,
  SCALES,
  SCHEMA_VERSION,
  createId,
  createPadGrid,
  defaultScale,
  type ArrangementClip,
  type AssetId,
  type AudioAsset,
  type CellSize,
  type Clip,
  type EffectId,
  type EffectInstance,
  type PadGrid,
  type PadMapping,
  type Project,
  type ScaleName,
  type ScaleSettings,
  type Scene,
  type SynthVoice,
  type TrackSequencer,
  type Track,
  type TrackId,
} from '../types'

const STORAGE_KEY = 'ddd.project.v1'
const CELL_SIZE_STORAGE_KEY = 'ddd.cellSize.v1'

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
  }
}

// ---- phase 1.5 additions ------------------------------------------------
//
// These arrived in schema v2. Projects saved before that are migrated here with
// sensible defaults rather than rejected.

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
      peaks,
      // buffer is intentionally absent: it is rebuilt at runtime.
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
    // Start from the defaults so effects added in later versions still load.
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

  return {
    id,
    name,
    type: (value['type'] as Track['type']) ?? 'instrument',
    color: typeof value['color'] === 'string' ? value['color'] : '#8a8f99',
    devices: parseDevices(value['devices']),
    sequencer: parseSequencer(value['sequencer']),
    mixer: {
      volume: clamp(volume, 0, 2),
      pan: clamp(pan, -1, 1),
      muted: rawMixer['muted'] === true,
      solo: rawMixer['solo'] === true,
      armed: rawMixer['armed'] === true,
    },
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
    content: content['kind'] === 'audio'
      ? { kind: 'audio', assetId: String(content['assetId'] ?? '') }
      : { kind: 'synth', voice: (content['voice'] as SynthVoice) ?? 'pad' },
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

/**
 * Clip-cell size (appearance). Stored apart from the project: it is a
 * per-browser preference, so it survives loading a different project and
 * is not carried by exported `.ddd.json` files. Any missing or invalid
 * value falls back to `DEFAULT_CELL_SIZE`.
 */
export function loadCellSize(): CellSize {
  try {
    const raw = window.localStorage.getItem(CELL_SIZE_STORAGE_KEY)
    return isCellSize(raw) ? raw : DEFAULT_CELL_SIZE
  } catch (err) {
    console.warn('[DDD] no se pudo leer el tamaño de celda guardado', err)
    return DEFAULT_CELL_SIZE
  }
}

export function saveCellSize(size: CellSize): void {
  try {
    window.localStorage.setItem(CELL_SIZE_STORAGE_KEY, size)
  } catch (err) {
    console.warn('[DDD] no se pudo guardar el tamaño de celda', err)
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