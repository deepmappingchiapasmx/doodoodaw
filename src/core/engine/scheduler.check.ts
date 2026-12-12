/**
 * Timing checks for the lookahead scheduler.
 * Run: node --experimental-strip-types src/core/engine/scheduler.check.ts
 *
 * These assert the musical grid. They do not open an audio device.
 */

import assert from 'node:assert/strict'
import type { SequencerStep } from '../types'
import {
  LATE_WINDOW_SEC,
  LOOKAHEAD_SEC,
  beatToContextTime,
  clipLengthSeconds,
  contextTimeToBeat,
  arrangementWindow,
  initialStepIndex,
  nextGridTime,
  planLoopStarts,
  planSteps,
  resolveArp,
  stepHit,
  stepIndexFor,
} from './scheduler.ts'

function on(note: number, velocity = 0.8): SequencerStep {
  return { on: true, note, velocity }
}

function off(note = 0): SequencerStep {
  return { on: false, note, velocity: 1 }
}

// Beat <-> host time is an exact inverse, and each step is measured from the
// anchor. A late step must not shift the ones after it.
{
  const bpm = 124
  const grid = 0.25
  const anchor = 100
  const stepSec = grid / (bpm / 60)
  let maxErr = 0
  for (let i = 0; i < 4000; i += 1) {
    const t = beatToContextTime(i * grid, 0, anchor, bpm)
    const back = contextTimeToBeat(t, 0, anchor, bpm)
    maxErr = Math.max(maxErr, Math.abs(t - (anchor + i * stepSec)), Math.abs(back - i * grid))
  }
  assert.ok(maxErr < 1e-6, `grid drifted by ${maxErr}`)
}

// 16th notes at 120 bpm are exactly 0.125 s apart, including step 0 at the anchor.
{
  const times = [0, 1, 2, 3, 16].map((i) => beatToContextTime(i * 0.25, 0, 10, 120))
  assert.deepEqual(times, [10, 10.125, 10.25, 10.375, 12])
}

// Arming on a boundary includes that step. Arming mid-step waits for the next one.
assert.equal(initialStepIndex(0, 0.25), 0)
assert.equal(initialStepIndex(1, 0.25), 4)
assert.equal(initialStepIndex(0.1, 0.25), 1)

// Clip launch uses the grid line under the click, or the next one.
// At 120 bpm a 1/8 note is 0.25 s. The anchor itself launches now.
assert.equal(nextGridTime(10, 0, 10, 120, 0.5), 10)
assert.equal(nextGridTime(10.001, 0, 10, 120, 0.5), 10.001)
assert.equal(nextGridTime(10.125, 0, 10, 120, 0.5), 10.25)

// Arrangement: a clip under the playhead starts now, a future one waits, a finished one is done.
assert.deepEqual(arrangementWindow(0, 4, 0, 0.5), { fromBeat: 0 })
assert.deepEqual(arrangementWindow(0, 4, 1.5, 2), { fromBeat: 1.5 })
assert.equal(arrangementWindow(8, 4, 0, 1), 'pending')
assert.equal(arrangementWindow(0, 4, 4, 5), 'done')

// One lookahead window at the starter tempo schedules the downbeat and nothing past the horizon.
{
  const now = 10
  const planned = planSteps(0, 0.25, now, now + LOOKAHEAD_SEC, 0, now, 124)
  assert.ok(planned.steps.length >= 1)
  assert.equal(planned.steps[0]?.when, now)
  assert.equal(planned.steps[0]?.raw, 0)
  for (const step of planned.steps) {
    assert.ok(step.when === null || step.when <= now + LOOKAHEAD_SEC)
  }
  const next = planSteps(planned.nextRaw, 0.25, now, now + LOOKAHEAD_SEC, 0, now, 124)
  assert.equal(next.steps.length, 0)
  assert.equal(next.nextRaw, planned.nextRaw)
}

// A stalled wake jumps the hole. It does not stack the expired steps on "now".
{
  const now = 10
  const horizon = now + LOOKAHEAD_SEC
  const planned = planSteps(0, 0.25, now, horizon, 0, 0, 120)
  const played = planned.steps.filter((step) => step.when !== null)
  assert.ok(played.length >= 1)
  assert.ok(played.length < 4)
  // 120 bpm, 16th notes: the step that belongs at t=10 is raw 80, not a burst from raw 0.
  assert.equal(played[0]?.raw, 80)
  assert.equal(played[0]?.when, 10)
  for (const step of played) {
    assert.ok((step.when ?? 0) >= now)
    assert.ok((step.when ?? 0) <= horizon)
  }
  // The cursor has moved past the hole, so the next wake cannot replay it.
  assert.ok(planned.nextRaw > 80)
  const again = planSteps(planned.nextRaw, 0.25, now, horizon, 0, 0, 120)
  assert.equal(again.steps.length, 0)
  assert.equal(again.nextRaw, planned.nextRaw)
}

// Loops: spacing stays exact, a stall skips rather than bursting, a short clip fills the window.
{
  const steady = planLoopStarts(1, 0.5, 1, 2.1)
  assert.deepEqual(steady.starts, [1, 1.5, 2])
  assert.equal(steady.nextStart, 2.5)

  const stalled = planLoopStarts(1, 0.5, 1.2, 1.3)
  assert.deepEqual(stalled.starts, [])
  assert.ok(stalled.nextStart > 1.2 - LATE_WINDOW_SEC)

  const slightlyLate = planLoopStarts(1.19, 0.5, 1.2, 1.3)
  assert.deepEqual(slightlyLate.starts, [1.2])
  assert.equal(slightlyLate.nextStart, 1.69)

  // A cursor left seconds behind must not dump every missed iteration onto "now".
  const burst = planLoopStarts(0, 0.05, 5, 5.1)
  assert.deepEqual(burst.starts, [])
  assert.ok(burst.nextStart > 0)

  // One hundred iterations from a fixed anchor land on the anchor, not on "a bit later each time".
  let cursor = 5
  const length = clipLengthSeconds(4, 120)
  for (let i = 0; i < 100; i += 1) {
    const plan = planLoopStarts(cursor, length, cursor, cursor)
    assert.equal(plan.starts[0], cursor)
    cursor = plan.nextStart
  }
  assert.ok(Math.abs(cursor - (5 + 100 * length)) < 1e-9)
}

// Step grid, including an off step and a wrap.
{
  const steps = [on(0), off(), on(4), on(7)]
  assert.equal(stepHit(steps, 'note', 1), null)
  assert.equal(stepHit(steps, 'note', 2)?.semitone, 4)
  assert.equal(stepHit(steps, 'drum', 2)?.semitone, 0)
  assert.equal(stepIndexFor(4, 5), 1)
  assert.equal(stepIndexFor(4, -1), 3)
}

// Arpeggiator: one event per rate window, stable order, random that does not flicker.
{
  const chord = [on(0), on(3), on(7), on(10)]
  const up = [0, 1, 2, 3, 4].map((raw) => resolveArp(chord, 'note', 'up', 1, raw)?.semitone)
  assert.deepEqual(up, [0, 3, 7, 10, 0])

  const down = [0, 1, 2, 3].map((raw) => resolveArp(chord, 'note', 'down', 1, raw)?.semitone)
  assert.deepEqual(down, [10, 7, 3, 0])

  const ping = [0, 1, 2, 3, 4, 5, 6].map((raw) => resolveArp(chord, 'note', 'updown', 1, raw)?.semitone)
  assert.deepEqual(ping, [0, 3, 7, 10, 7, 3, 0])

  assert.equal(resolveArp(chord, 'note', 'up', 2, 1), null)
  assert.equal(resolveArp(chord, 'note', 'up', 2, 2)?.semitone, 3)

  const first = resolveArp(chord, 'note', 'random', 1, 6)
  const second = resolveArp(chord, 'note', 'random', 1, 6)
  assert.deepEqual(first, second)
  const chosen = new Set<number>()
  for (let raw = 0; raw < 16; raw += 1) {
    const hit = resolveArp(chord, 'note', 'random', 1, raw)
    if (hit) chosen.add(hit.semitone)
  }
  assert.ok(chosen.size > 1)
  assert.equal(resolveArp([off(), off()], 'note', 'up', 1, 0), null)
}

console.log('scheduler checks passed')
