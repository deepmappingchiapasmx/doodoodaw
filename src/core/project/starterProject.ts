/**
 * DooDooDaw - Starter project.
 *
 * Loaded on first run so the app is never an empty grid. Doubles as a worked
 * example of the project format.
 */

import {
  DEFAULT_MASTER_VOLUME,
  SCHEMA_VERSION,
  createClip,
  createId,
  createPadGrid,
  createScene,
  createTrack,
  defaultScale,
  type Project,
  type SynthVoice,
  type TrackId,
} from '../types'

interface TrackBlueprint {
  name: string
  type: 'audio' | 'midi' | 'instrument' | 'return'
  voice: SynthVoice
  /** Scene index -> voice override, or null for an empty slot. */
  clips: Record<number, { voice: SynthVoice; name: string } | null>
}

const BLUEPRINT: TrackBlueprint[] = [
  {
    name: 'Kick',
    type: 'midi',
    voice: 'kick',
    clips: { 0: { voice: 'kick', name: 'Kick' }, 1: { voice: 'kick', name: 'Kick' } },
  },
  {
    name: 'Hat',
    type: 'midi',
    voice: 'hat',
    clips: { 0: { voice: 'hat', name: 'Hat' }, 1: { voice: 'hat', name: 'Hat Open' } },
  },
  {
    name: 'Snare',
    type: 'midi',
    voice: 'snare',
    clips: { 0: { voice: 'snare', name: 'Snare' }, 2: { voice: 'snare', name: 'Snare' } },
  },
  {
    name: 'Bass',
    type: 'instrument',
    voice: 'bass',
    clips: { 0: { voice: 'bass', name: 'Bass A' }, 1: { voice: 'bass', name: 'Bass B' } },
  },
  {
    name: 'Pad',
    type: 'instrument',
    voice: 'pad',
    clips: { 0: { voice: 'pad', name: 'Pad Am' }, 2: { voice: 'pad', name: 'Pad F' } },
  },
  {
    name: 'Pluck',
    type: 'instrument',
    voice: 'pluck',
    clips: { 1: { voice: 'pluck', name: 'Pluck' }, 3: { voice: 'pluck', name: 'Pluck Alt' } },
  },
  {
    name: 'Lead',
    type: 'instrument',
    voice: 'lead',
    clips: { 3: { voice: 'lead', name: 'Lead' } },
  },
  {
    name: 'Audio 1',
    type: 'audio',
    voice: 'pluck',
    clips: { 2: { voice: 'pluck', name: 'Audio Clip' } },
  },
  {
    name: 'FX Return',
    type: 'return',
    voice: 'pad',
    clips: {},
  },
]

const SCENE_NAMES = ['Intro', 'Groove', 'Break', 'Full']

export function createStarterProject(): Project {
  const tracks = BLUEPRINT.map((bp, index) => createTrack(bp.name, index, bp.type))
  const scenes = SCENE_NAMES.map((n) => createScene(n))

  const slots: Record<TrackId, (ReturnType<typeof createClip> | null)[]> = {}
  tracks.forEach((track, trackIndex) => {
    const bp = BLUEPRINT[trackIndex]
    slots[track.id] = scenes.map((_, slotIndex) => {
      const spec = bp?.clips[slotIndex]
      if (!spec) return null
      return createClip(spec.name, track.color, spec.voice, 4)
    })
  })

  // Add a return track for reverb/delay sends.
  const returnTrack = createTrack('Reverb Return', tracks.length, 'return')
  returnTrack.mixer.sends = {}
  const returnTrackId = returnTrack.id
  const returnSlots: Record<TrackId, (null)[]> = { [returnTrackId]: scenes.map(() => null) }
  tracks.push(returnTrack)
  Object.assign(slots, returnSlots)

  // Add a send routing from each audio/instrument track to the return.
  const sends = tracks
    .filter((t) => t.type !== 'return' && t.type !== 'master')
    .map((t) => ({
      id: createId(),
      sourceTrackId: t.id,
      returnTrackId,
      amount: 0.2,
    }))

  return {
    schemaVersion: SCHEMA_VERSION,
    name: `Proyecto sin título ${new Date().toLocaleDateString('es-ES')}`,
    bpm: 124,
    timeSignature: [4, 4],
    tracks,
    scenes,
    slots,
    assets: {},
    arrangement: [],
    pads: createPadGrid('8x8'),
    scale: defaultScale(),
    masterVolume: DEFAULT_MASTER_VOLUME,
    masterDevices: [],
    returnTracks: [returnTrackId],
    sends,
    groups: [],
    tempoAutomation: [],
    timeSignatureChanges: [],
    markers: [],
    undoHistory: [],
    automation: [],
    midiMappings: [],
    plugins: [],
    renderSettings: {
      mode: 'offline',
      format: 'wav',
      sampleRate: 44100,
      bitDepth: 24,
      dither: true,
      normaliseDb: -1,
      stems: false,
      includeMaster: true,
      startBeat: 0,
      endBeat: null,
    },
  }
}

export function createEmptyProject(trackCount = 8, sceneCount = 8): Project {
  const tracks = Array.from({ length: trackCount }, (_, i) =>
    createTrack(`Pista ${i + 1}`, i, i % 2 === 0 ? 'instrument' : 'audio'),
  )
  const scenes = Array.from({ length: sceneCount }, (_, i) => createScene(`Escena ${i + 1}`))
  const slots: Record<TrackId, (null)[]> = {}
  for (const track of tracks) {
    slots[track.id] = scenes.map(() => null)
  }

  // Add a master return track for reverb.
  const returnTrack = createTrack('Reverb Return', trackCount, 'return')
  returnTrack.mixer.sends = {}
  const returnTrackId = returnTrack.id
  tracks.push(returnTrack)
  slots[returnTrackId] = scenes.map(() => null)

  const sends = tracks
    .filter((t) => t.type !== 'return')
    .map((t) => ({
      id: createId(),
      sourceTrackId: t.id,
      returnTrackId,
      amount: 0.2,
    }))

  return {
    schemaVersion: SCHEMA_VERSION,
    name: `Proyecto ${createId().slice(0, 8)}`,
    bpm: 120,
    timeSignature: [4, 4],
    tracks,
    scenes,
    slots,
    assets: {},
    arrangement: [],
    pads: createPadGrid('4x4'),
    scale: defaultScale(),
    masterVolume: DEFAULT_MASTER_VOLUME,
    masterDevices: [],
    returnTracks: [returnTrackId],
    sends,
    groups: [],
    tempoAutomation: [],
    timeSignatureChanges: [],
    markers: [],
    undoHistory: [],
    automation: [],
    midiMappings: [],
    plugins: [],
    renderSettings: {
      mode: 'offline',
      format: 'wav',
      sampleRate: 44100,
      bitDepth: 24,
      dither: true,
      normaliseDb: -1,
      stems: false,
      includeMaster: true,
      startBeat: 0,
      endBeat: null,
    },
  }
}
