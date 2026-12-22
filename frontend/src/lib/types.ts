export type StickerColor = 'butter' | 'coral' | 'sage' | 'cream'

export interface Prediction {
  id: number
  label: string
  cn: string
  confidence: number
  crop_url?: string
}

export interface WordItem {
  word: string
  ipa: string
  meaning: string
  pos: string
  example: string
  category: string
  confidence: number
  bbox: number[]
  crop_url?: string
  predictions?: Prediction[]
}

export interface RecognizeResult {
  image_hash: string
  image_url: string
  thumb_url: string
  sticker_url?: string
  width: number
  height: number
  words: WordItem[]
  label: string
  predictions: Prediction[]
  uncertain: boolean
  cached: boolean
  fallback: boolean
  provider: string
  demo: boolean
  elapsed_ms: number
}

export interface DemoItem {
  name: string
  title: string
  subtitle: string
  image_url: string
}

export interface Health {
  ok: boolean
  app: string
  version: string
  provider: string
  mock: boolean
  model: string
  vision_configured: boolean
  tts: string
  words: number
}

export interface JournalItem {
  id: number
  word: string
  ipa: string
  meaning: string
  pos: string
  example: string
  category: string
  image_url: string
  note: string
  collection: string
  color: StickerColor
  rotation: number
  pos_x: number
  pos_y: number
  sort_order: number
  created_at: string
  updated_at: string
}

export interface JournalPage {
  items: JournalItem[]
  next_cursor: number | null
  total: number
}

export interface JournalWords {
  words: string[]
}

export interface DayActivity {
  date: string
  label: string
  count: number
}

export interface TopWord {
  word: string
  meaning: string
  count: number
}

export interface CollectionCount {
  name: string
  count: number
}

export interface Stats {
  scans: number
  cache_hits: number
  cache_hit_rate: number
  saved_words: number
  saved_total: number
  unique_words: number
  saves_today: number
  recognitions: number
  days: DayActivity[]
  top_words: TopWord[]
  collections: CollectionCount[]
  provider: string
  mock: boolean
}

export interface JournalPayload {
  word: string
  image_url?: string
  note?: string
  collection?: string
  color?: StickerColor
  rotation?: number
  pos_x?: number
  pos_y?: number
}
