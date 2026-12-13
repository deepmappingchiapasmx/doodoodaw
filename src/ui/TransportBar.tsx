/**
 * Transport bar: playback, tempo, position and project-level actions.
 */

import { useEffect, useRef } from 'react'
import type { DddEngine, TransportSnapshot } from '../core/engine/Engine'

export type ViewMode = 'session' | 'arrangement' | 'pads'

interface TransportBarProps {
  snapshot: TransportSnapshot
  engine: DddEngine | null
  projectName: string
  bpm: number
  masterVolume: number
  metronomeEnabled: boolean
  beatsPerBar: number
  view: ViewMode
  browserOpen: boolean
  detailOpen: boolean
  canUndo: boolean
  canRedo: boolean
  onViewChange: (view: ViewMode) => void
  onToggleBrowser: () => void
  onToggleDetail: () => void
  onUndo: () => void
  onRedo: () => void
  onTogglePlay: () => void
  onStop: () => void
  onBpmChange: (bpm: number) => void
  onMasterVolume: (value: number) => void
  onToggleMetronome: () => void
  onNew: () => void
  onOpen: () => void
  onSave: () => void
  onSaveAs: () => void
  onLoadExample: () => void
  onImportAudio: () => void
}

const STAGE_LABELS = {
  session: 'Session',
  arrangement: 'Arrangement',
} as const

export function TransportBar({
  snapshot,
  engine,
  projectName,
  bpm,
  masterVolume,
  metronomeEnabled,
  beatsPerBar,
  view,
  browserOpen,
  detailOpen,
  canUndo,
  canRedo,
  onViewChange,
  onToggleBrowser,
  onToggleDetail,
  onUndo,
  onRedo,
  onTogglePlay,
  onStop,
  onBpmChange,
  onMasterVolume,
  onToggleMetronome,
  onNew,
  onOpen,
  onSave,
  onSaveAs,
  onLoadExample,
  onImportAudio,
}: TransportBarProps) {
  const masterMeterRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!engine) return
    return engine.on('masterMeter', (meter) => {
      const el = masterMeterRef.current
      if (!el) return
      const scaled = Math.min(1, Math.sqrt(meter.peak) * 1.15)
      el.style.height = `${(scaled * 100).toFixed(1)}%`
      el.style.background = scaled >= 0.9 ? 'var(--danger)' : 'var(--accent)'
    })
  }, [engine])

  return (
    <div className="transport">
      <div className="transport__brand">
        Doo<span>Doo</span>Daw
      </div>

      <div className="transport__group">
        <button
          type="button"
          className={`btn btn--undo${!canUndo ? ' is-disabled' : ''}`}
          onClick={onUndo}
          disabled={!canUndo}
          title="Deshacer (Ctrl+Z)"
          aria-label="Deshacer"
        >
          ↶
        </button>
        <button
          type="button"
          className={`btn btn--redo${!canRedo ? ' is-disabled' : ''}`}
          onClick={onRedo}
          disabled={!canRedo}
          title="Rehacer (Ctrl+Y)"
          aria-label="Rehacer"
        >
          ↷
        </button>
        <button
          type="button"
          className={`btn btn--play${snapshot.playing ? ' is-playing' : ''}`}
          onClick={onTogglePlay}
          title="Reproducir / parar (Espacio)"
        >
          {snapshot.playing ? '❚❚ Pausa' : '▶ Play'}
        </button>
        <button type="button" className="btn btn--stop" onClick={onStop} title="Parar y volver al inicio">
          ■ Stop
        </button>
        <button
          type="button"
          className={`btn btn--metronome${metronomeEnabled ? ' is-on' : ''}`}
          onClick={onToggleMetronome}
          title="Metrónomo: clic en cada tiempo"
          aria-pressed={metronomeEnabled}
        >
          Metro
        </button>
      </div>

      <div className="transport__group">
        <span className="transport__label">Pos</span>
        <span className="transport__pos">{formatPosition(snapshot.positionBeats, beatsPerBar)}</span>
      </div>

      <div className="transport__group">
        <span className="transport__label">BPM</span>
        <input
          className="transport__value"
          type="number"
          min={20}
          max={300}
          step={0.1}
          value={bpm}
          onChange={(e) => {
            const next = Number(e.target.value)
            if (Number.isFinite(next) && next >= 20 && next <= 300) onBpmChange(next)
          }}
          title="Tempo del proyecto"
        />
      </div>

      <div className="transport__group">
        <span className="transport__label">Master</span>
        <input
          className="transport__master"
          type="range"
          min={0}
          max={200}
          step={1}
          value={Math.round(masterVolume * 100)}
          onChange={(e) => onMasterVolume(Number(e.target.value) / 100)}
          title="Volumen del bus master"
          aria-label="Volumen master"
        />
        <span className="transport__value transport__value--master">
          {Math.round(masterVolume * 100)}%
        </span>
        <div className="mastermeter" title="Nivel master">
          <div ref={masterMeterRef} className="mastermeter__fill" style={{ height: '0%' }} />
        </div>
      </div>

      <span className="transport__spacer" />

      <div className="viewtabs" role="tablist" aria-label="Vista principal">
        {(Object.keys(STAGE_LABELS) as (keyof typeof STAGE_LABELS)[]).map((mode) => (
          <button
            key={mode}
            type="button"
            role="tab"
            aria-selected={view === mode}
            className={`viewtab${view === mode ? ' is-on' : ''}`}
            onClick={() => onViewChange(mode)}
            title="Tab alterna Session y Arrangement"
          >
            {STAGE_LABELS[mode]}
          </button>
        ))}
      </div>

      <button
        type="button"
        className={`viewtab viewtab--solo${view === 'pads' ? ' is-on' : ''}`}
        onClick={() => onViewChange('pads')}
        title="Pads de directo y grabación"
      >
        Pads
      </button>

      <div className="viewtabs" role="group" aria-label="Paneles">
        <button
          type="button"
          className={`viewtab${browserOpen ? ' is-on' : ''}`}
          aria-pressed={browserOpen}
          onClick={onToggleBrowser}
          title="Mostrar u ocultar el navegador"
        >
          Navegador
        </button>
        <button
          type="button"
          className={`viewtab${detailOpen ? ' is-on' : ''}`}
          aria-pressed={detailOpen}
          onClick={onToggleDetail}
          title="Mostrar u ocultar notas, dispositivos y voz"
        >
          Detalle
        </button>
      </div>

      <span className="transport__spacer" />

      <div className="transport__group">
        <span className="transport__label" title="Nombre del proyecto">
          {projectName}
        </span>
      </div>

      <div className="transport__group">
        <button type="button" className="btn" onClick={onImportAudio} title="Importar un archivo de audio (WAV, MP3, FLAC, OGG)">
          + Audio
        </button>
        <button type="button" className="btn" onClick={onNew} title="Proyecto vacío">
          Nuevo
        </button>
        <button type="button" className="btn" onClick={onLoadExample} title="Cargar el proyecto de ejemplo">
          Ejemplo
        </button>
        <button type="button" className="btn" onClick={onOpen} title="Abrir un archivo .json">
          Abrir
        </button>
        <button type="button" className="btn" onClick={onSave} title="Guardar en este navegador">
          Guardar
        </button>
        <button type="button" className="btn" onClick={onSaveAs} title="Descargar como archivo">
          Exportar
        </button>
      </div>
    </div>
  )
}

/** Live-style position: bar.beat.sixteenth, all 1-based. */
export function formatPosition(positionBeats: number, beatsPerBar: number): string {
  const safeBar = Math.max(1, beatsPerBar)
  const totalSixteenths = Math.max(0, positionBeats) * 4
  const bar = Math.floor(totalSixteenths / (safeBar * 4)) + 1
  const beat = Math.floor((totalSixteenths % (safeBar * 4)) / 4) + 1
  const sixteenth = Math.floor(totalSixteenths % 4) + 1
  return `${bar}.${beat}.${sixteenth}`
}