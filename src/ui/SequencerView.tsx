/**
 * Sequencer View — the rhythm grid.
 *
 * One lane per track. Steps are equal length in beats, so the grid follows the
 * project tempo. In 'note' mode a step carries a degree of the active scale
 * rather than a raw semitone, which makes it hard to place a clashing note.
 *
 * The arpeggiator is not a separate feature: with an arp mode set, the ON steps
 * become a chord and the engine unfolds it instead of reading the steps.
 */

import {
  ARP_LABELS,
  ARP_MODES,
  NOTE_NAMES,
  SCALES,
  VOICE_CATEGORY,
  VOICE_LABELS,
  type ArpMode,
  type OscPatch,
  type Project,
  type ScaleSettings,
  type SynthVoice,
  type Track,
  type TrackId,
  type TrackSequencer,
} from '../core/types'
import { OscPanel } from './OscPanel'

interface SequencerViewProps {
  project: Project
  /** Current step per track, from the engine. */
  playingSteps: Record<string, number>
  onAdd: (trackId: TrackId) => void
  onRemove: (trackId: TrackId) => void
  onToggle: (trackId: TrackId) => void
  onStep: (trackId: TrackId, index: number) => void
  onStepVelocity: (trackId: TrackId, index: number, value: number) => void
  onCycleNote: (trackId: TrackId, index: number) => void
  onVoice: (trackId: TrackId, voice: SynthVoice) => void
  onUseOsc: (trackId: TrackId) => void
  onOsc: (trackId: TrackId, patch: OscPatch) => void
  onAuditionOsc: (trackId: TrackId) => void
  onMode: (trackId: TrackId, mode: 'drum' | 'note') => void
  onArpMode: (trackId: TrackId, mode: ArpMode) => void
  onArpRate: (trackId: TrackId, rate: number) => void
  onPreview: (trackId: TrackId, index: number) => void
  /** When set, the pane shows only this track. The detail view uses it. */
  focusTrackId?: TrackId | null
}

export function SequencerView(props: SequencerViewProps) {
  const { project } = props
  const focused = props.focusTrackId
    ? (project.tracks.find((t) => t.id === props.focusTrackId) ?? null)
    : null
  const pool = props.focusTrackId ? (focused ? [focused] : []) : project.tracks
  const withSeq = pool.filter((t) => t.sequencer !== null)
  const without = pool.filter((t) => t.sequencer === null)

  return (
    <div className="seq">
      <div className="seq__bar">
        <span className="seq__title">{focused ? `Notas · ${focused.name}` : 'Secuenciador'}</span>
        <span className="seq__hint">
          Clic para activar · Mayús+clic sube la nota · Alt+clic ajusta la
          intensidad · rejilla de {project.scale.gridBeats}♩
        </span>
        <span className="transport__spacer" />
        <span className="seq__legend">
          Escala: <strong>{NOTE_NAMES[project.scale.root]} {SCALES[project.scale.scale].length === 12 ? 'cromática' : project.scale.scale}</strong>
        </span>
      </div>

      <div className="seq__body">
        {withSeq.length === 0 ? (
          <div className="seq__empty">
            <h3>{focused ? `${focused.name} no tiene rejilla de notas` : 'Ninguna pista tiene secuenciador'}</h3>
            <p>
              {focused
                ? 'Créala con el botón de abajo. Suena cuando das a Play.'
                : 'Elige una pista abajo para darle una rejilla. El secuenciador corre sobre el transporte: si no está en marcha, no suena.'}
            </p>
          </div>
        ) : (
          withSeq.map((track) => (
            <Lane
              key={track.id}
              track={track}
              seq={track.sequencer as TrackSequencer}
              scale={project.scale}
              beatsPerBar={project.timeSignature[0]}
              playingStep={props.playingSteps[track.id] ?? -1}
              onRemove={props.onRemove}
              onToggle={props.onToggle}
              onStep={props.onStep}
              onStepVelocity={props.onStepVelocity}
              onCycleNote={props.onCycleNote}
              onVoice={props.onVoice}
              onUseOsc={props.onUseOsc}
              onOsc={props.onOsc}
              onAuditionOsc={props.onAuditionOsc}
              onMode={props.onMode}
              onArpMode={props.onArpMode}
              onArpRate={props.onArpRate}
              onPreview={props.onPreview}
            />
          ))
        )}

        {without.length > 0 ? (
          <div className="seq__add">
            <span className="seq__addLabel">Añadir secuenciador a:</span>
            {without.map((track) => (
              <button
                key={track.id}
                type="button"
                className="seq__addBtn"
                onClick={() => props.onAdd(track.id)}
              >
                <span className="seq__addSwatch" style={{ background: track.color }} />
                {track.name}
              </button>
            ))}
          </div>
        ) : null}
      </div>
    </div>
  )
}

function Lane({
  track,
  seq,
  scale,
  beatsPerBar,
  playingStep,
  onRemove,
  onToggle,
  onStep,
  onStepVelocity,
  onCycleNote,
  onVoice,
  onUseOsc,
  onOsc,
  onAuditionOsc,
  onMode,
  onArpMode,
  onArpRate,
  onPreview,
}: {
  track: Track
  seq: TrackSequencer
  scale: ScaleSettings
  beatsPerBar: number
  playingStep: number
  onRemove: (trackId: TrackId) => void
  onToggle: (trackId: TrackId) => void
  onStep: (trackId: TrackId, index: number) => void
  onStepVelocity: (trackId: TrackId, index: number, value: number) => void
  onCycleNote: (trackId: TrackId, index: number) => void
  onVoice: (trackId: TrackId, voice: SynthVoice) => void
  onUseOsc: (trackId: TrackId) => void
  onOsc: (trackId: TrackId, patch: OscPatch) => void
  onAuditionOsc: (trackId: TrackId) => void
  onMode: (trackId: TrackId, mode: 'drum' | 'note') => void
  onArpMode: (trackId: TrackId, mode: ArpMode) => void
  onArpRate: (trackId: TrackId, rate: number) => void
  onPreview: (trackId: TrackId, index: number) => void
}) {
  const handleStepClick = (index: number, event: React.MouseEvent): void => {
    if (event.altKey) {
      const step = seq.steps[index]
      if (!step || !step.on) return
      // Alt cycles through a few useful velocities instead of a fader.
      const levels = [0.4, 0.6, 0.8, 1]
      const current = levels.indexOf(Math.round(step.velocity * 10) / 10)
      onStepVelocity(track.id, index, levels[(current + 1) % levels.length] ?? 0.9)
      return
    }
    if (event.shiftKey && seq.mode === 'note') {
      onCycleNote(track.id, index)
      onPreview(track.id, index)
      return
    }
    onStep(track.id, index)
    onPreview(track.id, index)
  }

  const degrees = SCALES[scale.scale]
  const perBar = Math.max(1, Math.round(beatsPerBar / scale.gridBeats))

  return (
    <div className="lane">
      <div className="lane__side">
        <button
          type="button"
          className={`lane__power${seq.enabled ? ' is-on' : ''}`}
          onClick={() => onToggle(track.id)}
          title={seq.enabled ? 'Parar esta pista' : 'Activar esta pista'}
          aria-pressed={seq.enabled}
        >
          ●
        </button>
        <span className="lane__swatch" style={{ background: track.color }} />
        <span className="lane__name" title={track.name}>
          {track.name}
        </span>
        <button
          type="button"
          className="lane__remove"
          onClick={() => onRemove(track.id)}
          title="Quitar el secuenciador de esta pista"
          aria-label={`Quitar secuenciador de ${track.name}`}
        >
          ✕
        </button>

        <div className="lane__controls">
          <select
            className="lane__select"
            value={seq.mode}
            onChange={(e) => onMode(track.id, e.target.value as 'drum' | 'note')}
            aria-label={`Modo de ${track.name}`}
          >
            <option value="drum">Ritmo</option>
            <option value="note">Nota</option>
          </select>
          <select
            className="lane__select"
            value={seq.source === 'osc' ? '__osc__' : seq.voice}
            onChange={(e) => {
              const value = e.target.value
              if (value === '__osc__') onUseOsc(track.id)
              else onVoice(track.id, value as SynthVoice)
            }}
            aria-label={`Voz de ${track.name}`}
          >
            <option value="__osc__">♪ Osciladores</option>
            {(Object.keys(VOICE_LABELS) as SynthVoice[]).map((voice) => (
              <option key={voice} value={voice}>
                {VOICE_CATEGORY[voice] === 'percussion' ? '●' : '♪'} {VOICE_LABELS[voice]}
              </option>
            ))}
          </select>
          <select
            className={`lane__select lane__select--arp${seq.arp.mode !== 'off' ? ' is-on' : ''}`}
            value={seq.arp.mode}
            onChange={(e) => onArpMode(track.id, e.target.value as ArpMode)}
            aria-label={`Arpegio de ${track.name}`}
          >
            {ARP_MODES.map((mode) => (
              <option key={mode} value={mode}>
                Arp: {ARP_LABELS[mode]}
              </option>
            ))}
          </select>
          {seq.arp.mode !== 'off' ? (
            <select
              className="lane__select lane__select--sm"
              value={seq.arp.rate}
              onChange={(e) => onArpRate(track.id, Number(e.target.value))}
              aria-label={`Velocidad del arpegio de ${track.name}`}
            >
              {[1, 2, 3, 4, 6, 8].map((r) => (
                <option key={r} value={r}>
                  1/{r}
                </option>
              ))}
            </select>
          ) : null}
        </div>
      </div>

      <div className="lane__steps" style={{ gridTemplateColumns: `repeat(${seq.steps.length}, minmax(22px, 1fr))` }}>
        {seq.steps.map((step, index) => {
          const isBeat = index % perBar === 0
          const isPlaying = index === playingStep
          const noteName =
            seq.mode === 'note' ? NOTE_NAMES[((scale.root + degrees[step.note % degrees.length]! + 12) % 12)] : null
          return (
            <button
              key={index}
              type="button"
              className={`step${step.on ? ' is-on' : ''}${isBeat ? ' is-beat' : ''}${isPlaying ? ' is-playing' : ''}`}
              style={step.on ? { opacity: 0.45 + step.velocity * 0.55, background: track.color } : undefined}
              onClick={(e) => handleStepClick(index, e)}
              title={`Paso ${index + 1}${noteName ? ` · ${noteName}` : ''} · intensidad ${Math.round(step.velocity * 100)}%`}
              aria-label={`Paso ${index + 1}${step.on ? ' activo' : ' inactivo'}`}
              aria-pressed={step.on}
            >
              {step.on && seq.mode === 'note' && noteName ? (
                <span className="step__note">{noteName}</span>
              ) : null}
            </button>
          )
        })}
      </div>
      {seq.source === 'osc' ? (
        <OscPanel
          patch={seq.osc}
          onChange={(patch) => onOsc(track.id, patch)}
          onAudition={() => onAuditionOsc(track.id)}
        />
      ) : null}
    </div>
  )
}