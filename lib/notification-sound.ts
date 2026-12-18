import { isWorkshopMuted } from '@/lib/workshop-mute'

let audioContext: AudioContext | null = null

function getAudioContext() {
  if (typeof window === 'undefined') return null
  if (!audioContext) {
    const AudioContextClass = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!AudioContextClass) return null
    audioContext = new AudioContextClass()
  }
  return audioContext
}

// Browsers block audio until the user interacts with the page, so the context is resumed on the first gesture.
export function unlockNotificationSound() {
  const context = getAudioContext()
  if (context?.state === 'suspended') void context.resume()
}

const CHIME = [
  { frequency: 880, start: 0 },
  { frequency: 1174.66, start: 0.14 },
  { frequency: 1567.98, start: 0.28 },
]

export function playNewOrderSound() {
  playNotes(CHIME)
}

/** Longer, double chime used for external orders still waiting to be accepted. */
export function playExternalOrderAlarm() {
  playNotes([...CHIME, ...CHIME.map((note) => ({ ...note, start: note.start + 0.75 }))])
}

/**
 * Chat "pop-pop-ping": two quick marimba taps rising into a bright ping with a sparkle overtone.
 * Short and percussive, so it cuts through kitchen noise and stays distinct from the order chime.
 */
export function playMessageSound() {
  if (isWorkshopMuted()) return
  const tap = (frequency: number, start: number, length: number, peak: number) => [
    { frequency, start, length, peak },
    { frequency: frequency * 3, start, length: length * 0.35, peak: peak * 0.18 },
  ]
  playNotes([
    ...tap(783.99, 0, 0.22, 0.5),
    ...tap(1046.5, 0.11, 0.22, 0.5),
    ...tap(1567.98, 0.24, 0.8, 0.6),
  ], 0.5, 'sine')
  if (typeof navigator !== 'undefined' && 'vibrate' in navigator) navigator.vibrate?.([180, 80, 180])
}

type Note = { frequency: number; start: number; length?: number; peak?: number }

function playNotes(notes: Note[], length = 0.45, type: OscillatorType = 'sine') {
  if (isWorkshopMuted()) return
  const context = getAudioContext()
  if (!context) return
  if (context.state === 'suspended') void context.resume()

  const now = context.currentTime

  for (const note of notes) {
    const noteLength = note.length ?? length
    const oscillator = context.createOscillator()
    const gain = context.createGain()
    oscillator.type = type
    oscillator.frequency.value = note.frequency
    gain.gain.setValueAtTime(0.0001, now + note.start)
    gain.gain.exponentialRampToValueAtTime(note.peak ?? 0.35, now + note.start + 0.015)
    gain.gain.exponentialRampToValueAtTime(0.0001, now + note.start + noteLength)
    oscillator.connect(gain).connect(context.destination)
    oscillator.start(now + note.start)
    oscillator.stop(now + note.start + noteLength + 0.05)
  }
}
