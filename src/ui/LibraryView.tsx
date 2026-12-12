/**
 * Library (Browser) — the content catalogue.
 *
 * Every entry is a synthesised voice, so nothing here is a licensed sample.
 * Selecting a voice drops it into the target track's next free Session slot.
 *
 * Design note: the point is speed. One click to arm, one click to place.
 */

import { useMemo, useState } from 'react'
import {
  VOICE_CATEGORY,
  VOICE_LABELS,
  type AudioAsset,
  type Project,
  type SynthVoice,
  type TrackId,
  type VoiceCategory,
} from '../core/types'

interface LibraryViewProps {
  project: Project
  /** Track that receives the chosen voice. */
  targetTrackId: TrackId | null
  onTargetTrackChange: (trackId: TrackId) => void
  onPlace: (voice: SynthVoice, trackId: TrackId) => void
  /** Preview a voice without committing it to a slot. */
  onPreview: (voice: SynthVoice) => void
  /** Loops captured with the REC button, newest first. */
  recordedAssets: AudioAsset[]
  onLoadRecorded: (asset: AudioAsset) => void
  onExportWav: (asset: AudioAsset) => void
}

const CATEGORY_ORDER: VoiceCategory[] = ['percussion', 'bass', 'keys', 'lead']

const CATEGORY_LABELS: Record<VoiceCategory, string> = {
  percussion: 'Percusión',
  bass: 'Bajos',
  keys: 'Teclas',
  lead: 'Pads y Leads',
}

/** Lengths that feel musical without the user having to think about it. */
const DRUM_LENGTH = 4
const TONAL_LENGTH = 8

export function LibraryView({
  project,
  targetTrackId,
  onTargetTrackChange,
  onPlace,
  onPreview,
  recordedAssets,
  onLoadRecorded,
  onExportWav,
}: LibraryViewProps) {
  const [category, setCategory] = useState<VoiceCategory>('percussion')

  const voices = useMemo(
    () =>
      (Object.keys(VOICE_LABELS) as SynthVoice[])
        .filter((voice) => VOICE_CATEGORY[voice] === category)
        .sort((a, b) => VOICE_LABELS[a].localeCompare(VOICE_LABELS[b], 'es')),
    [category],
  )

  return (
    <div className="library">
      <div className="library__sidebar">
        <div className="library__section">
          <span className="library__sectionTitle">Categorías</span>
          {CATEGORY_ORDER.map((cat) => (
            <button
              key={cat}
              type="button"
              className={`library__cat${category === cat ? ' is-on' : ''}`}
              onClick={() => setCategory(cat)}
            >
              {CATEGORY_LABELS[cat]}
              <span className="library__count">
                {(Object.keys(VOICE_LABELS) as SynthVoice[]).filter(
                  (v) => VOICE_CATEGORY[v] === cat,
                ).length}
              </span>
            </button>
          ))}
        </div>

        <div className="library__section">
          <span className="library__sectionTitle">Pista destino</span>
          <select
            className="library__trackSelect"
            value={targetTrackId ?? ''}
            onChange={(e) => onTargetTrackChange(e.target.value)}
            aria-label="Pista donde colocar el sonido"
          >
            {project.tracks.map((track) => (
              <option key={track.id} value={track.id}>
                {track.name}
              </option>
            ))}
          </select>
        </div>

        <div className="library__section">
          <span className="library__sectionTitle">Mis grabaciones</span>
          {recordedAssets.length === 0 ? (
            <p className="library__empty">
              Graba loops desde la vista de Pads con el botón REC y aparecerán aquí.
            </p>
          ) : (
            recordedAssets.map((asset) => (
              <div key={asset.id} className="library__recordedRow">
                <button
                  type="button"
                  className="library__recorded"
                  onClick={() => onLoadRecorded(asset)}
                  title="Colocar esta grabación en la pista destino"
                >
                  <span className="library__recordedName">{asset.name}</span>
                  <span className="library__recordedDur">{asset.durationSeconds.toFixed(1)}s</span>
                </button>
                <button
                  type="button"
                  className="library__export"
                  onClick={() => onExportWav(asset)}
                  title="Exportar como WAV"
                  aria-label={`Exportar ${asset.name} como WAV`}
                >
                  ⬇
                </button>
              </div>
            ))
          )}
        </div>
      </div>

      <div className="library__gridWrap">
        <div className="library__head">
          <h2 className="library__title">{CATEGORY_LABELS[category]}</h2>
          <span className="library__hint">
            Clic para colocar en la pista destino · Mayús+clic para solo escuchar
          </span>
        </div>
        <div className="library__grid">
          {voices.map((voice) => {
            const length = VOICE_CATEGORY[voice] === 'percussion' ? DRUM_LENGTH : TONAL_LENGTH
            return (
              <button
                key={voice}
                type="button"
                className="libItem"
                onClick={(e) => {
                  if (e.shiftKey) onPreview(voice)
                  else onPlace(voice, targetTrackId ?? project.tracks[0]?.id ?? '')
                }}
                title={`${VOICE_LABELS[voice]} — ${length} pulsos`}
              >
                <span className="libItem__name">{VOICE_LABELS[voice]}</span>
                <span className="libItem__len">{length}♩</span>
              </button>
            )
          })}
        </div>
      </div>
    </div>
  )
}