/**
 * Subscribe to one track's level meter.
 *
 * Meters update at ~30 Hz. Routing them through component state would re-render
 * the whole track row, so each meter subscribes on its own and writes straight
 * to the DOM via a CSS custom property.
 *
 * Depends only on the DddEngine interface, never on an implementation (AD-001).
 */

import { useEffect, useRef } from 'react'
import type { DddEngine } from '../core/engine/Engine'
import type { TrackId } from '../core/types'

export function useTrackMeter(
  engine: DddEngine,
  trackId: TrackId,
  elementRef: React.RefObject<HTMLDivElement | null>,
): void {
  const lastPaint = useRef(0)

  useEffect(() => {
    const unsubscribe = engine.on('meterUpdate', (id, meter) => {
      if (id !== trackId) return
      const now = performance.now()
      // Cap DOM writes at ~30 Hz regardless of the engine's event rate.
      if (now - lastPaint.current < 32) return
      lastPaint.current = now
      const el = elementRef.current
      if (!el) return
      const scaled = Math.min(1, Math.sqrt(meter.peak) * 1.15)
      el.style.height = `${(scaled * 100).toFixed(1)}%`
    })
    return unsubscribe
  }, [engine, trackId, elementRef])
}