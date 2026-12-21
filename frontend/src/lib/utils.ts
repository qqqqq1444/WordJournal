import clsx, { type ClassValue } from 'clsx'
import type { StickerColor } from './types'

export function cn(...inputs: ClassValue[]): string {
  return clsx(inputs)
}

export function hashString(input: string): number {
  let h = 2166136261
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

/** 贴纸微旋转：-3° ~ 3°，同一个词稳定不变。 */
export function rotationFor(word: string, index = 0): number {
  const v = ((hashString(`${word}:${index}`) % 601) / 100) - 3
  return Math.round(v * 10) / 10
}

export const CATEGORY_META: Record<string, { label: string; en: string; color: StickerColor }> = {
  food: { label: '食物', en: 'FOOD', color: 'coral' },
  drink: { label: '饮品', en: 'DRINK', color: 'butter' },
  animal: { label: '动物', en: 'ANIMAL', color: 'butter' },
  nature: { label: '自然', en: 'NATURE', color: 'sage' },
  weather: { label: '天气', en: 'WEATHER', color: 'sage' },
  home: { label: '家居', en: 'HOME', color: 'cream' },
  tech: { label: '数码', en: 'TECH', color: 'sage' },
  transport: { label: '交通', en: 'TRANSPORT', color: 'butter' },
  clothing: { label: '服饰', en: 'CLOTHING', color: 'coral' },
  place: { label: '地点', en: 'PLACE', color: 'sage' },
  school: { label: '学习', en: 'SCHOOL', color: 'butter' },
  body: { label: '身体', en: 'BODY', color: 'coral' },
  object: { label: '物品', en: 'OBJECT', color: 'cream' },
}

export function categoryMeta(category: string) {
  return CATEGORY_META[category] ?? CATEGORY_META.object
}

export function defaultStickerColor(category: string): StickerColor {
  return categoryMeta(category).color
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB'
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(bytes < 10 * 1024 ? 1 : 0)} KB`
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`
}

export function formatDateCN(date = new Date()): string {
  const week = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'][date.getDay()]
  return `${date.getMonth() + 1} 月 ${date.getDate()} 日 · ${week}`
}

export function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v))
}

export function formatTime(iso: string): string {
  // "2026-12-19 12:30:00" -> "12-19 12:30"
  if (!iso) return ''
  const m = iso.match(/^\d{4}-(\d{2}-\d{2})[ T](\d{2}:\d{2})/)
  return m ? `${m[1]} ${m[2]}` : iso.slice(0, 16)
}
