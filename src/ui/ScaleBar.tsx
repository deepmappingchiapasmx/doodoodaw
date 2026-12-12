/**
 * Scale and quantise bar.
 *
 * Root note, scale and grid resolution. Keeping this in beats (not seconds)
 * means changing the tempo does not break anything the musician laid down.
 *
 * The scale also drives the note grid in the sequencer (Phase 2); for now it is
 * stored and displayed so the musical groundwork is in place.
 */

import {
  GRID_OPTIONS,
  NOTE_NAMES,
  SCALE_LABELS,
  SCALES,
  type ScaleName,
  type ScaleSettings,
} from '../core/types'

interface ScaleBarProps {
  scale: ScaleSettings
  onChange: (next: ScaleSettings) => void
}

export function ScaleBar({ scale, onChange }: ScaleBarProps) {
  const intervals = SCALES[scale.scale]
  // Show one octave plus the root of the next, the usual cheat-sheet range.
  const shown = [...intervals, ...intervals.map((i) => i + 12), intervals[0] ?? 0].filter(
    (v, i, a) => a.indexOf(v) === i,
  )

  return (
    <div className="scalebar">
      <div className="scalebar__group">
        <span className="scalebar__label">Tónica</span>
        <div className="scalebar__notes">
          {NOTE_NAMES.map((name, index) => (
            <button
              key={name}
              type="button"
              className={`noteChip${scale.root === index ? ' is-on' : ''}`}
              onClick={() => onChange({ ...scale, root: index })}
              aria-pressed={scale.root === index}
            >
              {name}
            </button>
          ))}
        </div>
      </div>

      <div className="scalebar__group">
        <span className="scalebar__label">Escala</span>
        <select
          className="scalebar__select"
          value={scale.scale}
          onChange={(e) => onChange({ ...scale, scale: e.target.value as ScaleName })}
          aria-label="Escala musical"
        >
          {(Object.keys(SCALES) as ScaleName[]).map((name) => (
            <option key={name} value={name}>
              {SCALE_LABELS[name]}
            </option>
          ))}
        </select>
      </div>

      <div className="scalebar__group">
        <span className="scalebar__label">Octava</span>
        <input
          className="scalebar__octave"
          type="number"
          min={0}
          max={9}
          value={scale.octave}
          onChange={(e) => {
            const next = Number(e.target.value)
            if (Number.isFinite(next)) onChange({ ...scale, octave: Math.min(9, Math.max(0, Math.round(next))) })
          }}
          aria-label="Octava"
        />
      </div>

      <div className="scalebar__group">
        <span className="scalebar__label">Rejilla</span>
        <div className="scalebar__notes">
          {GRID_OPTIONS.map((option) => (
            <button
              key={option.beats}
              type="button"
              className={`noteChip${scale.gridBeats === option.beats ? ' is-on' : ''}`}
              onClick={() => onChange({ ...scale, gridBeats: option.beats })}
              aria-pressed={scale.gridBeats === option.beats}
              title={`Cuantización ${option.label}: secuenciador y lanzamiento de clips`}
            >
              {option.label}
            </button>
          ))}
        </div>
      </div>

      <div className="scalebar__cheat" title={`${NOTE_NAMES[scale.root]} ${SCALE_LABELS[scale.scale]}`}>
        {shown.map((interval) => {
          const semitone = scale.root + interval
          const name = NOTE_NAMES[((semitone % 12) + 12) % 12]
          return (
            <span className="cheatNote" key={interval}>
              {name}
            </span>
          )
        })}
      </div>
    </div>
  )
}