/**
 * DooDooDaw - loop recorder worklet.
 *
 * Runs on the audio thread and accumulates the master bus so a live performance
 * can be captured and turned into a clip. Plain JS on purpose: it is loaded via
 * `audioWorklet.addModule()` from /public, not bundled.
 *
 * Protocol
 *   main -> worklet: { type: 'start' }
 *   main -> worklet: { type: 'stop' }   -> replies { type: 'stereo', left, right, sampleRate }
 *   main -> worklet: { type: 'reset' }
 *
 * `left` / `right` are transferred ArrayBuffers, so nothing is copied twice.
 */

const MIN_DB = -60

class DddRecorderProcessor extends AudioWorkletProcessor {
  constructor() {
    super()
    this.recording = false
    /** @type {Float32Array[]} accumulated mono channel pairs, one entry per chunk */
    this.chunks = []
    this.frames = 0
    this.channelsSeen = 2

    this.port.onmessage = (event) => {
      const data = event.data
      if (!data) return
      if (data.type === 'start') {
        this.chunks = []
        this.frames = 0
        this.recording = true
      } else if (data.type === 'reset') {
        this.chunks = []
        this.frames = 0
        this.recording = false
      } else if (data.type === 'stop') {
        this.recording = false
        this.flush()
      }
    }
  }

  flush() {
    const left = new Float32Array(this.frames)
    const right = new Float32Array(this.frames)

    let offset = 0
    for (const chunk of this.chunks) {
      left.set(chunk[0], offset)
      right.set(chunk[chunk.length > 1 ? 1 : 0], offset)
      offset += chunk[0].length
    }

    this.chunks = []
    this.frames = 0

    this.port.postMessage(
      { type: 'stereo', left: left.buffer, right: right.buffer, sampleRate },
      [left.buffer, right.buffer],
    )
  }

  process(inputs) {
    const input = inputs[0]
    if (this.recording && input && input.length > 0 && input[0] && input[0].length > 0) {
      // Mono sources still get a duplicated right channel so the rest of the
      // pipeline can assume stereo.
      const chunk = [
        new Float32Array(input[0]),
        new Float32Array(input.length > 1 && input[1] ? input[1] : input[0]),
      ]
      this.chunks.push(chunk)
      this.frames += chunk[0].length

      // Hard cap of ~5 minutes so a forgotten recording cannot exhaust memory.
      if (this.frames > sampleRate * 300) this.flush()
    }
    return true
  }
}

registerProcessor('ddd-recorder', DddRecorderProcessor)

// Referenced so linters do not strip the constant; documents the intent of the
// silent floor used by the main thread when trimming recordings.
void MIN_DB