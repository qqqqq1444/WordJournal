/** 浏览器发音：懒加载声音列表 + 已播放词缓存（同词不重复初始化）。 */

const SPOKEN_KEY = 'wj_spoken_words'
let voicesCache: SpeechSynthesisVoice[] | null = null
let voicesPromise: Promise<SpeechSynthesisVoice[]> | null = null
const spoken: Set<string> = new Set()

try {
  const raw = JSON.parse(localStorage.getItem(SPOKEN_KEY) || '[]')
  if (Array.isArray(raw)) raw.forEach((w) => typeof w === 'string' && spoken.add(w))
} catch {
  /* ignore */
}

export function ttsSupported(): boolean {
  return typeof window !== 'undefined' && 'speechSynthesis' in window && typeof SpeechSynthesisUtterance !== 'undefined'
}

function loadVoices(): Promise<SpeechSynthesisVoice[]> {
  if (voicesCache && voicesCache.length) return Promise.resolve(voicesCache)
  if (voicesPromise) return voicesPromise
  voicesPromise = new Promise((resolve) => {
    const synth = window.speechSynthesis
    const finish = () => {
      const v = synth.getVoices().filter((x) => x.lang.toLowerCase().startsWith('en'))
      if (v.length) voicesCache = v
      resolve(v.length ? v : synth.getVoices())
    }
    const initial = synth.getVoices()
    if (initial.length) {
      voicesCache = initial
      resolve(initial)
      return
    }
    let done = false
    const once = () => {
      if (done) return
      done = true
      finish()
    }
    synth.addEventListener('voiceschanged', once, { once: true })
    setTimeout(once, 900)
  })
  return voicesPromise
}

function pickVoice(voices: SpeechSynthesisVoice[]): SpeechSynthesisVoice | null {
  const en = voices.filter((v) => v.lang.toLowerCase().startsWith('en'))
  const pool = en.length ? en : voices
  const preferred = ['natural', 'aria', 'jenny', 'samantha', 'google us english', 'zira', 'susan', 'daniel']
  for (const key of preferred) {
    const hit = pool.find((v) => v.name.toLowerCase().includes(key))
    if (hit) return hit
  }
  return pool.find((v) => v.lang.toLowerCase() === 'en-us') || pool[0] || null
}

export function isSpoken(word: string): boolean {
  return spoken.has(word.toLowerCase())
}

export function markSpoken(word: string): void {
  const key = word.toLowerCase()
  spoken.add(key)
  try {
    localStorage.setItem(SPOKEN_KEY, JSON.stringify(Array.from(spoken).slice(-200)))
  } catch {
    /* ignore */
  }
}

export function stopSpeaking(): void {
  if (ttsSupported()) {
    try {
      window.speechSynthesis.cancel()
    } catch {
      /* ignore */
    }
  }
}

export async function speakWord(
  word: string,
  handlers: { onStart?: () => void; onEnd?: () => void },
): Promise<boolean> {
  if (!ttsSupported()) {
    handlers.onEnd?.()
    return false
  }
  const synth = window.speechSynthesis
  try {
    synth.cancel()
  } catch {
    /* ignore */
  }
  const voices = await loadVoices()
  await new Promise((r) => setTimeout(r, 45))
  const utter = new SpeechSynthesisUtterance(word)
  utter.lang = 'en-US'
  utter.rate = 0.88
  utter.pitch = 1.02
  const voice = pickVoice(voices)
  if (voice) utter.voice = voice
  let started = false
  utter.onstart = () => {
    started = true
    handlers.onStart?.()
  }
  utter.onend = () => handlers.onEnd?.()
  utter.onerror = () => {
    if (!started) handlers.onStart?.()
    handlers.onEnd?.()
  }
  try {
    synth.speak(utter)
  } catch {
    handlers.onEnd?.()
    return false
  }
  markSpoken(word)
  return true
}
