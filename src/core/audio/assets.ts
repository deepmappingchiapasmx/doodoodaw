/**
 * DooDooDaw - Audio asset helpers.
 *
 * Pure functions only. The engine owns the AudioContext and does the actual
 * decoding (see DddEngine.decodeAsset); this file just shapes the result.
 */

/** Waveform resolution. 160 buckets looks fine at any zoom we support. */
export const PEAK_BUCKETS = 160

/** Normalised peak envelope for waveform drawing. */
export function computePeaks(buffer: AudioBuffer, buckets = PEAK_BUCKETS): number[] {
  const data = buffer.getChannelData(0)
  if (data.length === 0) return new Array<number>(buckets).fill(0)

  const blockSize = Math.max(1, Math.floor(data.length / buckets))
  const peaks: number[] = []
  for (let i = 0; i < buckets; i += 1) {
    const start = i * blockSize
    const end = Math.min(start + blockSize, data.length)
    let peak = 0
    for (let j = start; j < end; j += 1) {
      const abs = Math.abs(data[j] ?? 0)
      if (abs > peak) peak = abs
    }
    peaks.push(peak)
  }
  return peaks
}

/** How many beats an asset spans at a given tempo. */
export function beatsForDuration(durationSeconds: number, bpm: number): number {
  if (bpm <= 0) return 4
  return Math.max(0.25, (durationSeconds * bpm) / 60)
}

/**
 * Snap a beat count to a musical grid (whole bars or halves) so imported
 * material does not immediately look out of time.
 */
export function snapToBars(beats: number, beatsPerBar: number): number {
  const bar = Math.max(1, beatsPerBar)
  const bars = Math.max(1, Math.round(beats / bar))
  return bars * bar
}