export type SoundName =
  | 'catch' | 'star' | 'coal' | 'miss' | 'slow' | 'magnet' | 'turbo' | 'tick' | 'expire' | 'start' | 'over' | 'heal'
  | 'drop' | 'perfect' | 'grow' | 'fall' | 'scene'

type Tone = { freq: number; to?: number; type?: OscillatorType; at?: number; dur: number; vol?: number; filter?: number }

const SOUNDS: Record<SoundName, Tone[]> = {
  heal: [
    { freq: 523, type: 'sine', dur: 0.14, vol: 0.18 },
    { freq: 659, type: 'sine', at: 0.08, dur: 0.14, vol: 0.18 },
    { freq: 784, type: 'sine', at: 0.16, dur: 0.14, vol: 0.18 },
    { freq: 1047, type: 'triangle', at: 0.24, dur: 0.35, vol: 0.2 },
  ],
  drop: [
    { freq: 220, to: 90, type: 'triangle', dur: 0.12, vol: 0.3 },
    { freq: 1800, to: 600, type: 'square', dur: 0.05, vol: 0.05, filter: 3500 },
  ],
  perfect: [
    { freq: 1175, type: 'sine', dur: 0.16, vol: 0.18 },
    { freq: 1760, type: 'triangle', at: 0.05, dur: 0.22, vol: 0.12 },
  ],
  grow: [
    { freq: 660, to: 1320, type: 'triangle', dur: 0.3, vol: 0.16 },
    { freq: 990, to: 1980, type: 'sine', at: 0.08, dur: 0.3, vol: 0.1 },
  ],
  fall: [{ freq: 600, to: 80, type: 'sawtooth', dur: 0.7, vol: 0.14, filter: 1400 }],
  scene: [
    { freq: 523, type: 'triangle', dur: 0.15, vol: 0.16 },
    { freq: 659, type: 'triangle', at: 0.12, dur: 0.15, vol: 0.16 },
    { freq: 784, type: 'triangle', at: 0.24, dur: 0.15, vol: 0.16 },
    { freq: 1047, type: 'sine', at: 0.36, dur: 0.5, vol: 0.2 },
    { freq: 1319, type: 'sine', at: 0.36, dur: 0.5, vol: 0.1 },
  ],
  catch: [{ freq: 880, to: 1320, type: 'triangle', dur: 0.09, vol: 0.22 }],
  star: [
    { freq: 1047, type: 'sine', dur: 0.18, vol: 0.2 },
    { freq: 1319, type: 'sine', at: 0.07, dur: 0.18, vol: 0.2 },
    { freq: 1568, type: 'sine', at: 0.14, dur: 0.3, vol: 0.22 },
  ],
  coal: [
    { freq: 180, to: 70, type: 'sawtooth', dur: 0.3, vol: 0.28, filter: 900 },
    { freq: 120, to: 60, type: 'square', at: 0.04, dur: 0.25, vol: 0.12, filter: 600 },
  ],
  miss: [{ freq: 520, to: 260, type: 'square', dur: 0.16, vol: 0.1, filter: 1800 }],
  slow: [
    { freq: 1200, to: 300, type: 'sine', dur: 0.6, vol: 0.2 },
    { freq: 1568, type: 'triangle', at: 0.05, dur: 0.4, vol: 0.1 },
  ],
  magnet: [
    { freq: 300, to: 900, type: 'square', dur: 0.22, vol: 0.1, filter: 2200 },
    { freq: 600, to: 1200, type: 'triangle', at: 0.12, dur: 0.25, vol: 0.16 },
  ],
  turbo: [
    { freq: 140, to: 1400, type: 'sawtooth', dur: 0.45, vol: 0.18, filter: 2600 },
    { freq: 70, to: 140, type: 'square', dur: 0.45, vol: 0.08, filter: 500 },
  ],
  tick: [{ freq: 1760, type: 'square', dur: 0.04, vol: 0.06, filter: 3000 }],
  expire: [
    { freq: 660, type: 'triangle', dur: 0.08, vol: 0.12 },
    { freq: 440, type: 'triangle', at: 0.09, dur: 0.12, vol: 0.12 },
  ],
  start: [
    { freq: 784, type: 'triangle', dur: 0.12, vol: 0.16 },
    { freq: 988, type: 'triangle', at: 0.1, dur: 0.12, vol: 0.16 },
    { freq: 1175, type: 'triangle', at: 0.2, dur: 0.25, vol: 0.18 },
  ],
  over: [
    { freq: 523, type: 'triangle', dur: 0.2, vol: 0.18 },
    { freq: 415, type: 'triangle', at: 0.18, dur: 0.2, vol: 0.18 },
    { freq: 311, to: 260, type: 'triangle', at: 0.36, dur: 0.5, vol: 0.2 },
  ],
}

export function createGameAudio() {
  let ctx: AudioContext | null = null
  let master: GainNode | null = null
  let muted = false

  const ensure = () => {
    if (typeof window === 'undefined') return null
    if (!ctx) {
      const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
      if (!AC) return null
      ctx = new AC()
      master = ctx.createGain()
      master.gain.value = 0.7
      master.connect(ctx.destination)
    }
    if (ctx.state === 'suspended') void ctx.resume()
    return ctx
  }

  const play = (name: SoundName, pitch = 1) => {
    if (muted) return
    const ac = ensure()
    if (!ac || !master) return
    const now = ac.currentTime
    for (const tone of SOUNDS[name]) {
      const start = now + (tone.at ?? 0)
      const end = start + tone.dur
      const osc = ac.createOscillator()
      const gain = ac.createGain()
      osc.type = tone.type ?? 'sine'
      osc.frequency.setValueAtTime(tone.freq * pitch, start)
      if (tone.to) osc.frequency.exponentialRampToValueAtTime(tone.to * pitch, end)
      gain.gain.setValueAtTime(0.0001, start)
      gain.gain.exponentialRampToValueAtTime(tone.vol ?? 0.2, start + 0.01)
      gain.gain.exponentialRampToValueAtTime(0.0001, end)
      let node: AudioNode = osc
      if (tone.filter) {
        const lp = ac.createBiquadFilter()
        lp.type = 'lowpass'
        lp.frequency.value = tone.filter
        osc.connect(lp)
        node = lp
      }
      node.connect(gain)
      gain.connect(master)
      osc.start(start)
      osc.stop(end + 0.02)
    }
  }

  return {
    // Must be called from a user gesture so mobile browsers allow audio.
    unlock: () => void ensure(),
    play,
    setMuted: (value: boolean) => { muted = value },
    dispose: () => { void ctx?.close(); ctx = null; master = null },
  }
}
