/**
 * Device rack — the insert chain of one track.
 *
 * Shown in a drawer under the Session View for the selected track. Effects are
 * ordered top to bottom in signal order, and the whole chain can be bypassed
 * per device without losing its settings.
 */

import { EFFECT_ORDER, EFFECTS, defaultParams } from '../core/audio/effects'
import type { EffectId, EffectInstance, Track } from '../core/types'

interface DeviceRackProps {
  track: Track
  onClose: () => void
  onAdd: (trackId: string, type: EffectId) => void
  onRemove: (trackId: string, effectId: string) => void
  onParam: (trackId: string, effectId: string, paramId: string, value: number) => void
  onToggle: (trackId: string, effectId: string, enabled: boolean) => void
  onMove: (trackId: string, effectId: string, delta: number) => void
}

export function DeviceRack({
  track,
  onClose,
  onAdd,
  onRemove,
  onParam,
  onToggle,
  onMove,
}: DeviceRackProps) {
  const hasInput = track.type !== 'master'

  return (
    <section className="rack" aria-label={`Efectos de ${track.name}`}>
      <header className="rack__head">
        <span className="rack__trackSwatch" style={{ background: track.color }} />
        <h3 className="rack__title">{track.name}</h3>
        <span className="rack__count">
          {track.devices.length === 0
            ? 'sin efectos'
            : `${track.devices.length} efecto${track.devices.length === 1 ? '' : 's'}`}
        </span>
        <span className="transport__spacer" />
        {hasInput ? <AddEffectMenu onPick={(type) => onAdd(track.id, type)} /> : null}
        <button type="button" className="btn btn--icon" onClick={onClose} title="Cerrar efectos" aria-label="Cerrar efectos">
          ✕
        </button>
      </header>

      <div className="rack__body">
        {track.devices.length === 0 ? (
          <p className="rack__empty">
            Esta pista no tiene efectos. Añade uno arriba — la señal va de izquierda a derecha.
          </p>
        ) : (
          track.devices.map((device, index) => (
            <DevicePanel
              key={device.id}
              device={device}
              isFirst={index === 0}
              isLast={index === track.devices.length - 1}
              onParam={(paramId, value) => onParam(track.id, device.id, paramId, value)}
              onToggle={(enabled) => onToggle(track.id, device.id, enabled)}
              onRemove={() => onRemove(track.id, device.id)}
              onMove={(delta) => onMove(track.id, device.id, delta)}
            />
          ))
        )}
      </div>
    </section>
  )
}

function DevicePanel({
  device,
  isFirst,
  isLast,
  onParam,
  onToggle,
  onRemove,
  onMove,
}: {
  device: EffectInstance
  isFirst: boolean
  isLast: boolean
  onParam: (paramId: string, value: number) => void
  onToggle: (enabled: boolean) => void
  onRemove: () => void
  onMove: (delta: number) => void
}) {
  const def = EFFECTS[device.type]
  const params = device.params ?? defaultParams(device.type)

  return (
    <div className={`device${device.enabled ? '' : ' is-bypassed'}`}>
      <header className="device__head">
        <button
          type="button"
          className={`device__power${device.enabled ? ' is-on' : ''}`}
          onClick={() => onToggle(!device.enabled)}
          title={device.enabled ? 'Desactivar efecto' : 'Activar efecto'}
          aria-pressed={device.enabled}
        >
          ●
        </button>
        <span className="device__name">{def.name}</span>
        <span className="device__category">{def.category}</span>
        <span className="transport__spacer" />
        <button
          type="button"
          className="btn btn--icon"
          onClick={() => onMove(-1)}
          disabled={isFirst}
          title="Subir en la cadena"
          aria-label="Subir en la cadena"
        >
          ▲
        </button>
        <button
          type="button"
          className="btn btn--icon"
          onClick={() => onMove(1)}
          disabled={isLast}
          title="Bajar en la cadena"
          aria-label="Bajar en la cadena"
        >
          ▼
        </button>
        <button
          type="button"
          className="btn btn--icon"
          onClick={onRemove}
          title="Quitar efecto"
          aria-label={`Quitar ${def.name}`}
        >
          ✕
        </button>
      </header>

      <div className="device__params">
        {def.params.map((spec) => (
          <ParamControl
            key={spec.id}
            spec={spec}
            value={params[spec.id] ?? spec.default}
            onChange={(value) => onParam(spec.id, value)}
          />
        ))}
      </div>
    </div>
  )
}

/**
 * A single knob-less parameter control: a slider plus a numeric readout.
 *
 * Deliberately plain. Phase 2 can swap in a real rotary, but a horizontal
 * slider is easier to hit precisely, which matters more than looks here.
 */
function ParamControl({
  spec,
  value,
  onChange,
}: {
  spec: { id: string; name: string; min: number; max: number; default: number; unit?: string }
  value: number
  onChange: (value: number) => void
}) {
  const span = spec.max - spec.min || 1

  const setFromPointer = (event: React.PointerEvent<HTMLDivElement>): void => {
    const rect = event.currentTarget.getBoundingClientRect()
    if (rect.width === 0) return
    const ratio = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width))
    onChange(spec.min + ratio * span)
  }

  const handleDown = (event: React.PointerEvent<HTMLDivElement>): void => {
    event.currentTarget.setPointerCapture(event.pointerId)
    setFromPointer(event)
  }

  const handleMove = (event: React.PointerEvent<HTMLDivElement>): void => {
    if (!event.currentTarget.hasPointerCapture(event.pointerId)) return
    setFromPointer(event)
  }

  // 0..1 position, normalised so the default sits at a recognisable place.
  const percent = ((value - spec.min) / span) * 100
  const isDefault = Math.abs(value - spec.default) < span * 0.005

  return (
    <div className="param">
      <div className="param__top">
        <span className="param__name">{spec.name}</span>
        <input
          className="param__num"
          type="number"
          step={stepFor(span)}
          value={round(value)}
          onChange={(e) => {
            const next = Number(e.target.value)
            if (Number.isFinite(next)) {
              onChange(Math.min(spec.max, Math.max(spec.min, next)))
            }
          }}
          aria-label={`${spec.name} de ${spec.id}`}
        />
        {spec.unit ? <span className="param__unit">{spec.unit}</span> : null}
      </div>
      <div
        className="param__slider"
        onPointerDown={handleDown}
        onPointerMove={handleMove}
        role="slider"
        tabIndex={0}
        aria-label={spec.name}
        aria-valuemin={spec.min}
        aria-valuemax={spec.max}
        aria-valuenow={value}
        onDoubleClick={() => onChange(spec.default)}
        title={`${spec.name} — doble clic para el valor por defecto`}
      >
        <div
          className={`param__fill${isDefault ? ' is-default' : ''}`}
          style={{ width: `${Math.min(100, Math.max(0, percent))}%` }}
        />
      </div>
    </div>
  )
}

function AddEffectMenu({ onPick }: { onPick: (type: EffectId) => void }) {
  return (
    <select
      className="rack__add"
      value=""
      onChange={(e) => {
        if (e.target.value) onPick(e.target.value as EffectId)
      }}
      aria-label="Añadir efecto"
    >
      <option value="">+ Añadir efecto…</option>
      {EFFECT_ORDER.map((id) => (
        <option key={id} value={id}>
          {EFFECTS[id].name}
        </option>
      ))}
    </select>
  )
}

function stepFor(span: number): number {
  if (span >= 10000) return 100
  if (span >= 100) return 1
  if (span >= 10) return 0.1
  return 0.01
}

function round(value: number): number {
  return Math.round(value * 1000) / 1000
}