import type { StickerColor } from './types'

export interface StickerTheme {
  id: StickerColor
  label: string
  bgClass: string
  tapeClass: string
  swatch: string
  chipClass: string
}

export const STICKER_COLORS: StickerTheme[] = [
  {
    id: 'butter',
    label: '奶黄',
    bgClass: 'bg-gradient-to-br from-[#FFF9EC] to-[#FBE4BC]',
    tapeClass: 'tape',
    swatch: '#F2CC8F',
    chipClass: 'bg-butter/75 text-ink',
  },
  {
    id: 'coral',
    label: '暖橘',
    bgClass: 'bg-gradient-to-br from-[#FFF3EE] to-[#F8D2C6]',
    tapeClass: 'tape-coral',
    swatch: '#E07A5F',
    chipClass: 'bg-coral/20 text-ink',
  },
  {
    id: 'sage',
    label: '鼠尾草',
    bgClass: 'bg-gradient-to-br from-[#F0F8F3] to-[#CCE2D4]',
    tapeClass: 'tape-sage',
    swatch: '#81B29A',
    chipClass: 'bg-sage/25 text-ink',
  },
  {
    id: 'cream',
    label: '奶油',
    bgClass: 'bg-gradient-to-br from-[#FFFDF9] to-[#F3E7D9]',
    tapeClass: 'tape',
    swatch: '#F7EFE6',
    chipClass: 'bg-paper-2 text-ink',
  },
]

export const STICKER_THEME: Record<StickerColor, StickerTheme> = Object.fromEntries(
  STICKER_COLORS.map((c) => [c.id, c]),
) as Record<StickerColor, StickerTheme>
