/**
 * Lookahead scheduler for the prototype engine.
 *
 * Musical time stays in beats. Seconds appear only here, at the boundary with
 * the audio host (AudioContext.currentTime). Every note time is computed from
 * the transport anchor, so a late timer does not push the next note late.
 *
 * Pattern: Chris Wilson, "A Tale of Two Clocks". The UI clock (animation
 * frames) only paints. The audio clock schedules a short window ahead.
 * See docs/DECISIONS.md AD-009.
 */

import type { ArpMode, SequencerStep } from '../types'

/** How far ahead notes are handed to the audio clock. */
export const LOOKAHEAD_SEC = 0.1

/** How often the scheduler wakes. Shorter than the lookahead, so a late wake still hits the window. */
export const SCHEDULER_INTERVAL_MS = 25

/**
 * A step older than this is dropped. Playing a pile of late notes at once
 * sounds worse than skipping them.
 */
export const LATE_WINDOW_SEC = 0.02

/** A note this close to sounding is left with the audio thread. */
export const COMMIT_SEC = 0.001

export function beatsPerSecond(bpm: number): number {
  return (bpm > 0 ? bpm : 120) / 60
}

/** Audio-host time at which `beat` should sound, given the transport anchor. */
export function beatToContextTime(
  beat: number,
  startBeat: number,
  startCtxTime: number,
  bpm: number,
): number {
  return startCtxTime + (beat - startBeat) / beatsPerSecond(bpm)
}

/** Beat position at an audio-host time. Inverse of beatToContextTime. */
export function contextTimeToBeat(
  ctxTime: number,
  startBeat: number,
  startCtxTime: number,
  bpm: number,
): number {
  return startBeat + (ctxTime - startCtxTime) * beatsPerSecond(bpm)
}

/**
 * Host time of the next grid line a clip launch should use.
 *
 * A click that lands on a line (within `slackSec`) uses that line, so a scene
 * fired in the same turn the transport starts does not wait a whole cell.
 * Otherwise the launch waits for the following line. Musical time stays in beats.
 */
export function nextGridTime(
  now: number,
  startBeat: number,
  startCtxTime: number,
  bpm: number,
  gridBeats: number,
  slackSec = 0.005,
): number {
  const grid = gridBeats > 0 ? gridBeats : 0.25
  const beat = contextTimeToBeat(now, startBeat, startCtxTime, bpm)
  const raw = beat / grid
  const nextIndex = Math.ceil(raw - 1e-9)
  const nextTime = beatToContextTime(nextIndex * grid, startBeat, startCtxTime, bpm)
  const prevTime = beatToContextTime((nextIndex - 1) * grid, startBeat, startCtxTime, bpm)
  if (now - prevTime <= slackSec && now - prevTime >= -slackSec) return Math.max(now, prevTime)
  return Math.max(now, nextTime)
}

/**
 * Where an arrangement clip should start inside the lookahead window.
 *
 * `pending` means the clip has not reached the window yet.
 * `done` means its end is already at or before `beatNow`.
 * A session clip owning the track is the caller's concern: this only answers
 * the musical window.
 */
export function arrangementWindow(
  startBeat: number,
  lengthBeats: number,
  beatNow: number,
  beatHorizon: number,
): { fromBeat: number } | 'pending' | 'done' {
  const end = startBeat + Math.max(0, lengthBeats)
  if (end <= beatNow) return 'done'
  if (startBeat > beatHorizon) return 'pending'
  const fromBeat = Math.max(startBeat, beatNow)
  if (fromBeat >= end) return 'done'
  return { fromBeat }
}

/**
 * Clip length in seconds at the project tempo.
 * The 50 ms floor matches the engine: a zero-length clip would otherwise spin the loop planner.
 */
export function clipLengthSeconds(lengthBeats: number, bpm: number): number {
  return Math.max(0.05, lengthBeats / beatsPerSecond(bpm > 0 ? bpm : 120))
}

/**
 * First step index to arm when playback starts.
 * A beat that lands on a boundary (within float noise) includes that step.
 */
export function initialStepIndex(beat: number, gridBeats: number): number {
  const grid = gridBeats > 0 ? gridBeats : 0.25
  const raw = beat / grid
  const nearest = Math.round(raw)
  if (Math.abs(raw - nearest) <= 1e-4) return nearest
  return Math.ceil(raw - 1e-9)
}

export function stepIndexFor(length: number, raw: number): number {
  if (length <= 0) return 0
  return ((raw % length) + length) % length
}

export interface NoteHit {
  semitone: number
  stepIndex: number
  velocity: number
}

/** The note a normal (non-arp) step should play, or null when the step is off. */
export function stepHit(
  steps: readonly SequencerStep[],
  mode: 'drum' | 'note',
  raw: number,
): NoteHit | null {
  if (steps.length === 0) return null
  const index = stepIndexFor(steps.length, raw)
  const step = steps[index]
  if (!step?.on) return null
  return {
    semitone: mode === 'note' ? step.note : 0,
    stepIndex: index,
    velocity: step.velocity,
  }
}

/**
 * Deterministic pick. The same tick always chooses the same note, so a
 * reschedule after an edit does not rewrite the bar, and the playhead
 * matches the audio.
 */
export function randomIndex(tick: number, length: number): number {
  if (length <= 1) return 0
  let x = Math.imul(tick + 1, 0x9e3779b1)
  x ^= x >>> 16
  x = Math.imul(x, 0x7feb352d)
  x ^= x >>> 15
  return (x >>> 0) % length
}

function heldNotes(steps: readonly SequencerStep[], mode: 'drum' | 'note'): NoteHit[] {
  const held: NoteHit[] = []
  for (let index = 0; index < steps.length; index += 1) {
    const step = steps[index]
    if (!step?.on) continue
    held.push({
      // Drum mode ignores pitch. The voice stays at its own frequency.
      semitone: mode === 'note' ? step.note : 0,
      stepIndex: index,
      velocity: step.velocity,
    })
  }
  return held
}

function ordered(held: readonly NoteHit[], mode: ArpMode): NoteHit[] {
  if (mode === 'down') return [...held].reverse()
  if (mode === 'updown' && held.length > 2) {
    return [...held, ...held.slice(1, -1).reverse()]
  }
  return [...held]
}

/**
 * One arpeggio event for absolute step `raw`.
 * `rate` is "play every N grid steps" (the 1/1 … 1/8 control).
 * Returns null on the silent subdivisions between events.
 */
export function resolveArp(
  steps: readonly SequencerStep[],
  mode: 'drum' | 'note',
  arpMode: ArpMode,
  rate: number,
  raw: number,
): NoteHit | null {
  const safeRate = Math.max(1, Math.round(rate) || 1)
  if (raw % safeRate !== 0) return null
  const held = heldNotes(steps, mode)
  if (held.length === 0) return null
  const tick = Math.floor(raw / safeRate)
  if (arpMode === 'random') return held[randomIndex(tick, held.length)] ?? null
  const order = ordered(held, arpMode)
  return order[tick % order.length] ?? null
}

export interface PlannedStep {
  raw: number
  beat: number
  /** Null when the step is too late and must be skipped. */
  when: number | null
}

/**
 * Steps whose ideal time falls inside (now - lateWindow, horizon].
 * A cursor left behind a stall jumps to that window in one call. Late steps
 * are not enumerated and not stacked on "now", so the next wake cannot
 * replay the hole.
 */
export function planSteps(
  nextRaw: number,
  gridBeats: number,
  now: number,
  horizon: number,
  startBeat: number,
  startCtxTime: number,
  bpm: number,
  lateWindow = LATE_WINDOW_SEC,
  limit = 64,
): { steps: PlannedStep[]; nextRaw: number } {
  const steps: PlannedStep[] = []
  const grid = gridBeats > 0 ? gridBeats : 0.25
  const lateLine = now - lateWindow
  const beatCutoff = startBeat + (lateLine - startCtxTime) * beatsPerSecond(bpm)
  const cutoffRaw = Math.ceil(beatCutoff / grid - 1e-9)
  let raw = nextRaw
  if (Number.isFinite(cutoffRaw) && raw < cutoffRaw) raw = cutoffRaw

  for (let n = 0; n < limit; n += 1) {
    const beat = raw * grid
    const ideal = beatToContextTime(beat, startBeat, startCtxTime, bpm)
    if (ideal > horizon) break
    const tooLate = ideal < lateLine
    steps.push({
      raw,
      beat,
      when: tooLate ? null : Math.max(ideal, now),
    })
    raw += 1
  }
  return { steps, nextRaw: raw }
}

export interface LoopPlan {
  /** Start times to hand to the audio clock. Late ones are already clamped to `now`. */
  starts: number[]
  /** First iteration this call did not consider. */
  nextStart: number
}

/**
 * Loop iterations from `nextStart`, spaced by `lengthSec`, up to `horizon`.
 * Iterations older than the late window are skipped so a stall cannot fire
 * them all at once. Each call advances at most `limit` iterations.
 */
export function planLoopStarts(
  nextStart: number,
  lengthSec: number,
  now: number,
  horizon: number,
  lateWindow = LATE_WINDOW_SEC,
  limit = 8,
): LoopPlan {
  if (!(lengthSec > 0) || !Number.isFinite(nextStart)) {
    return { starts: [], nextStart }
  }
  const starts: number[] = []
  let t = nextStart
  let steps = 0
  while (t <= horizon && steps < limit) {
    if (t >= now - lateWindow) starts.push(Math.max(t, now))
    t += lengthSec
    steps += 1
  }
  return { starts, nextStart: t }
}
