/**
 * Range checks for the oscillator patch.
 * Run: node --experimental-strip-types src/core/audio/oscillator.check.ts
 */

import assert from 'node:assert/strict'
import { OSC_PRESETS, sanitizeOscPatch, scaleRootHz } from './oscillator.ts'

{
  const c4 = scaleRootHz(4, 0)
  const a4 = scaleRootHz(4, 9)
  assert.ok(Math.abs(c4 - 261.625565) < 0.001, `C4 was ${c4}`)
  assert.ok(Math.abs(a4 - 440) < 0.001, `A4 was ${a4}`)
}

{
  const junk = sanitizeOscPatch({
    fm: 4,
    cutoff: -10,
    resonance: 100,
    oscillators: [{ on: true, wave: 'nope', octave: 9, detune: 400, level: 3 }],
  })
  assert.equal(junk.fm, 1)
  assert.equal(junk.cutoff, 40)
  assert.equal(junk.resonance, 18)
  assert.equal(junk.oscillators[0]?.wave, 'sawtooth')
  assert.equal(junk.oscillators[0]?.octave, 2)
  assert.equal(junk.oscillators[0]?.detune, 100)
  assert.equal(junk.oscillators[0]?.level, 1)
  assert.equal(junk.oscillators[3]?.on, false)
}

for (const preset of OSC_PRESETS) {
  const clean = sanitizeOscPatch(preset.patch)
  assert.equal(clean.oscillators.length, 4)
  assert.ok(clean.oscillators.some((osc) => osc.on && osc.level > 0), preset.id)
  assert.deepEqual(clean, preset.patch)
}

console.log('oscillator checks passed')
