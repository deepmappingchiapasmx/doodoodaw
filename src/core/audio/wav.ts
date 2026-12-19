/**
 * Encode an AudioBuffer to a 16-bit PCM WAV file.
 *
 * Used to export loop recordings from the prototype. This is a pure data
 * transformation: it never touches the AudioContext, it only reads the samples
 * the engine already decoded. The UI still talks to the engine through the
 * DddEngine interface (AD-001); this file is a serialiser, not audio code.
 */

function writeAscii(view: DataView, offset: number, text: string): void {
  for (let i = 0; i < text.length; i += 1) {
    view.setUint8(offset + i, text.charCodeAt(i))
  }
}

export function audioBufferToWav(buffer: AudioBuffer): Blob {
  const channels = Math.max(1, buffer.numberOfChannels)
  const frameCount = buffer.length
  const bytesPerSample = 2
  const dataLength = frameCount * channels * bytesPerSample
  const arrayBuffer = new ArrayBuffer(44 + dataLength)
  const view = new DataView(arrayBuffer)

  writeAscii(view, 0, 'RIFF')
  view.setUint32(4, 36 + dataLength, true)
  writeAscii(view, 8, 'WAVE')
  writeAscii(view, 12, 'fmt ')
  view.setUint32(16, 16, true)
  view.setUint16(20, 1, true)
  view.setUint16(22, channels, true)
  view.setUint32(24, buffer.sampleRate, true)
  view.setUint32(28, buffer.sampleRate * channels * bytesPerSample, true)
  view.setUint16(32, channels * bytesPerSample, true)
  view.setUint16(34, 16, true)
  writeAscii(view, 36, 'data')
  view.setUint32(40, dataLength, true)

  let offset = 44
  for (let i = 0; i < frameCount; i += 1) {
    for (let ch = 0; ch < channels; ch += 1) {
      const sample = buffer.getChannelData(ch)[i] ?? 0
      const clamped = Math.max(-1, Math.min(1, sample))
      view.setInt16(offset, clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff, true)
      offset += bytesPerSample
    }
  }

  return new Blob([arrayBuffer], { type: 'audio/wav' })
}

/** File name for an exported WAV, sanitised for common filesystems. */
export function wavFileName(assetName: string): string {
  return `${assetName.replace(/[^\w-]+/g, '_') || 'loop'}.wav`
}

/** Trigger a browser download of a blob under the given file name. */
export function downloadBlob(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = fileName
  document.body.appendChild(anchor)
  anchor.click()
  document.body.removeChild(anchor)
  URL.revokeObjectURL(url)
}
