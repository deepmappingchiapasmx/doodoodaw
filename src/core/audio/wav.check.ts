/**
 * Checks for the WAV serialiser.
 * Run: node --experimental-strip-types src/core/audio/wav.check.ts
 */

import assert from 'node:assert/strict'
import { audioBufferToWav, wavFileName } from './wav.ts'

function fakeBuffer(sampleRate: number, channels: Float32Array[]): AudioBuffer {
  return {
    sampleRate,
    numberOfChannels: channels.length,
    length: channels[0]?.length ?? 0,
    getChannelData: (channel: number) => channels[channel] ?? new Float32Array(0),
  } as unknown as AudioBuffer
}

{
  // Two silent frames, stereo: 44 byte header + 2 frames * 2 ch * 2 bytes.
  const blob = audioBufferToWav(
    fakeBuffer(48000, [new Float32Array([0, 1]), new Float32Array([-1, 0.5])]),
  )
  assert.equal(blob.type, 'audio/wav')
  assert.equal(blob.size, 44 + 8)

  const bytes = new Uint8Array(await blob.arrayBuffer())
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const ascii = (offset: number, length: number) =>
    String.fromCharCode(...bytes.slice(offset, offset + length))
  assert.equal(ascii(0, 4), 'RIFF')
  assert.equal(ascii(8, 4), 'WAVE')
  assert.equal(view.getUint32(4, true), 36 + 8)
  assert.equal(view.getUint16(20, true), 1) // PCM
  assert.equal(view.getUint16(22, true), 2) // channels
  assert.equal(view.getUint32(24, true), 48000) // sample rate
  assert.equal(view.getUint16(34, true), 16) // bits per sample
  assert.equal(ascii(36, 4), 'data')
  assert.equal(view.getUint32(40, true), 8)
  // Samples are clamped to 16-bit PCM, interleaved by channel.
  assert.equal(view.getInt16(44, true), 0)
  assert.equal(view.getInt16(46, true), -32768)
  assert.equal(view.getInt16(48, true), 32767)
  // DataView truncates the scaled float toward zero.
  assert.equal(view.getInt16(50, true), Math.trunc(0.5 * 0x7fff))
}

{
  assert.equal(wavFileName('Loop 12:30:05'), 'Loop_12_30_05.wav')
  assert.equal(wavFileName('mi loop!'), 'mi_loop_.wav')
  assert.equal(wavFileName(''), 'loop.wav')
  assert.equal(wavFileName('ya-es_valido'), 'ya-es_valido.wav')
}

console.log('wav checks passed')
