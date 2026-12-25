import { Check, ImageDown, LoaderCircle, Move, NotebookTabs, Type, X } from 'lucide-react'
import { useLayoutEffect, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from 'react'
import { WordIcon } from '../../components/WordIcon'
import { api } from '../../lib/api'
import { STICKER_THEME } from '../../lib/stickerTheme'
import type { StickerTheme } from '../../lib/stickerTheme'
import type { JournalItem } from '../../lib/types'
import { categoryMeta, cn, formatTime } from '../../lib/utils'
import { useAppStore } from '../../store/useAppStore'

export const SHEET_ITEMS_PER_PAGE = 4
export const SHEET_WIDTH = 600
export const SHEET_HEIGHT = 840
const EXPORT_PIXEL_RATIO = 2.5

type TemplateId = 'butter' | 'sage' | 'blush'

interface PageTemplate {
  id: TemplateId
  base: string
  backgroundImage: string
  tapeClass: string
  accentText: string
  softText: string
}

const DOT_LAYER = 'radial-gradient(rgba(61,64,91,0.075) 1px, transparent 1.3px)'

const TEMPLATES: PageTemplate[] = [
  {
    id: 'butter',
    base: '#FBF1DD',
    backgroundImage: `${DOT_LAYER}, radial-gradient(circle at 86% 6%, rgba(242,204,143,0.72), transparent 36%), radial-gradient(circle at 6% 94%, rgba(224,122,95,0.22), transparent 42%), linear-gradient(180deg, #FDF8EC 0%, #F7EAD3 100%)`,
    tapeClass: 'tape',
    accentText: 'text-coral',
    softText: 'text-sage',
  },
  {
    id: 'sage',
    base: '#E9F2EB',
    backgroundImage: `${DOT_LAYER}, radial-gradient(circle at 10% 8%, rgba(129,178,154,0.42), transparent 38%), radial-gradient(circle at 92% 92%, rgba(242,204,143,0.48), transparent 42%), linear-gradient(180deg, #F3FAF4 0%, #E2EFE5 100%)`,
    tapeClass: 'tape-sage',
    accentText: 'text-sage',
    softText: 'text-coral',
  },
  {
    id: 'blush',
    base: '#FAEBE2',
    backgroundImage: `${DOT_LAYER}, radial-gradient(circle at 88% 8%, rgba(224,122,95,0.30), transparent 38%), radial-gradient(circle at 8% 90%, rgba(242,204,143,0.56), transparent 42%), linear-gradient(180deg, #FEF5EF 0%, #F8E3D6 100%)`,
    tapeClass: 'tape-coral',
    accentText: 'text-coral',
    softText: 'text-sage',
  },
]

type CardVariant = 'photo' | 'cutout' | 'quote' | 'hero'

interface SlotBox {
  x: number
  y: number
  w: number
  h: number
  rot: number
  z: number
  variant: CardVariant
}

interface JournalTextNote {
  id: string
  x: number
  y: number
  w: number
  h: number
  rot: number
  text: string
}

const JOURNAL_TEXTS_KEY = 'wj_journal_page_texts_v1'

function loadTextNotes(pageIndex: number): JournalTextNote[] {
  try {
    const stored = JSON.parse(localStorage.getItem(JOURNAL_TEXTS_KEY) || '{}') as Record<string, JournalTextNote[]>
    const notes = stored[String(pageIndex)]
    if (!Array.isArray(notes)) return []
    return notes.filter((note) => note && typeof note.id === 'string' && typeof note.text === 'string').slice(0, 20)
  } catch {
    return []
  }
}

function saveTextNotes(pageIndex: number, notes: JournalTextNote[]) {
  try {
    const stored = JSON.parse(localStorage.getItem(JOURNAL_TEXTS_KEY) || '{}') as Record<string, JournalTextNote[]>
    stored[String(pageIndex)] = notes
    localStorage.setItem(JOURNAL_TEXTS_KEY, JSON.stringify(stored))
  } catch {
    /* 隐私模式或存储已满时仍保留当前会话中的排版 */
  }
}

function useSheetDrag({
  editing,
  scale,
  box,
  onMove,
  onSave,
}: {
  editing: boolean
  scale: number
  box: { x: number; y: number; w: number; h: number }
  onMove: (x: number, y: number) => void
  onSave: (x: number, y: number, previousX: number, previousY: number) => void
}) {
  const dragRef = useRef<{
    pointerId: number
    startX: number
    startY: number
    x: number
    y: number
    previousX: number
    previousY: number
    moved: boolean
  } | null>(null)
  const suppressClickRef = useRef(false)

  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!editing || (event.pointerType === 'mouse' && event.button !== 0)) return
    if ((event.target as HTMLElement).closest('textarea, [contenteditable="true"]')) return
    event.preventDefault()
    event.currentTarget.setPointerCapture(event.pointerId)
    dragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      x: box.x,
      y: box.y,
      previousX: box.x,
      previousY: box.y,
      moved: false,
    }
  }

  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current
    if (!drag || drag.pointerId !== event.pointerId) return
    const dx = (event.clientX - drag.startX) / Math.max(scale, 0.01)
    const dy = (event.clientY - drag.startY) / Math.max(scale, 0.01)
    if (Math.hypot(dx, dy) > 3) drag.moved = true
    if (!drag.moved) return
    drag.x = Math.round(Math.max(4, Math.min(SHEET_WIDTH - box.w - 4, drag.previousX + dx)))
    drag.y = Math.round(Math.max(126, Math.min(SHEET_HEIGHT - box.h - 38, drag.previousY + dy)))
    onMove(drag.x, drag.y)
  }

  const onPointerUp = (event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current
    if (!drag || drag.pointerId !== event.pointerId) return
    dragRef.current = null
    if (!drag.moved) return
    suppressClickRef.current = true
    onSave(drag.x, drag.y, drag.previousX, drag.previousY)
    window.setTimeout(() => {
      suppressClickRef.current = false
    }, 120)
  }

  const onPointerCancel = () => {
    dragRef.current = null
  }

  return { suppressClickRef, dragHandlers: { onPointerDown, onPointerMove, onPointerUp, onPointerCancel } }
}

/** 每页 1–4 个单词的拼贴摆位（逻辑画布 600×840，导出时 2.5x） */
const SLOT_LAYOUTS: Record<number, SlotBox[]> = {
  1: [{ x: 66, y: 164, w: 468, h: 438, rot: -1.5, z: 2, variant: 'hero' }],
  2: [
    { x: 26, y: 152, w: 276, h: 362, rot: -2.2, z: 2, variant: 'photo' },
    { x: 300, y: 286, w: 274, h: 376, rot: 2.2, z: 3, variant: 'quote' },
  ],
  3: [
    { x: 24, y: 146, w: 294, h: 296, rot: -2, z: 2, variant: 'photo' },
    { x: 334, y: 136, w: 242, h: 270, rot: 2.6, z: 1, variant: 'cutout' },
    { x: 148, y: 446, w: 334, h: 322, rot: 1.4, z: 3, variant: 'hero' },
  ],
  4: [
    { x: 22, y: 140, w: 264, h: 300, rot: -2.2, z: 2, variant: 'photo' },
    { x: 308, y: 134, w: 270, h: 252, rot: 2.4, z: 1, variant: 'cutout' },
    { x: 26, y: 468, w: 262, h: 302, rot: 1.8, z: 3, variant: 'quote' },
    { x: 306, y: 416, w: 270, h: 348, rot: -1.8, z: 2, variant: 'hero' },
  ],
}

function sheetBackgroundStyle(template: PageTemplate): CSSProperties {
  return {
    backgroundColor: template.base,
    backgroundImage: template.backgroundImage,
    backgroundSize: '15px 15px, auto, auto, auto',
  }
}

function dateRangeOf(items: JournalItem[]): string {
  const dates = items
    .map((item) => item.created_at?.slice(0, 10))
    .filter((d): d is string => Boolean(d && /^\d{4}-\d{2}-\d{2}$/.test(d)))
    .sort()
  if (dates.length === 0) return ''
  const first = dates[0].replaceAll('-', '.')
  const last = dates[dates.length - 1].replaceAll('-', '.')
  return first === last ? first : `${first} – ${last}`
}

function wordSizeClass(word: string, variant: CardVariant): string {
  const len = word.length
  if (variant === 'hero') return len >= 12 ? 'text-[27px]' : len >= 9 ? 'text-[32px]' : 'text-[38px]'
  if (variant === 'photo') return len >= 12 ? 'text-[22px]' : len >= 9 ? 'text-[25px]' : 'text-[29px]'
  if (variant === 'cutout') return len >= 12 ? 'text-[20px]' : len >= 9 ? 'text-[23px]' : 'text-[26px]'
  return len >= 12 ? 'text-[22px]' : len >= 9 ? 'text-[25px]' : 'text-[28px]'
}

function waitForSheetImages(node: HTMLElement): Promise<void> {
  const images = Array.from(node.querySelectorAll('img'))
  return Promise.all(
    images.map(async (img) => {
      if (!img.complete) {
        await new Promise<void>((resolve) => {
          const done = () => {
            img.removeEventListener('load', done)
            img.removeEventListener('error', done)
            resolve()
          }
          img.addEventListener('load', done)
          img.addEventListener('error', done)
          window.setTimeout(done, 4000)
        })
      }
      try {
        await img.decode?.()
      } catch {
        /* 破图交由 html-to-image 处理 */
      }
    }),
  ).then(() => undefined)
}

function Sparkle({ size = 12, className }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <path
        d="M12 1.8c.9 5.6 3.6 8.3 9.2 9.2-5.6.9-8.3 3.6-9.2 9.2-.9-5.6-3.6-8.3-9.2-9.2 5.6-.9 8.3-3.6 9.2-9.2Z"
        fill="currentColor"
      />
    </svg>
  )
}

function HeartDoodle({ size = 18, className }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <path
        d="M12 20.2C7.2 16.6 3.4 13.2 3.4 8.9 3.4 6.2 5.5 4.2 8 4.2c1.6 0 3.1.8 4 2.1.9-1.3 2.4-2.1 4-2.1 2.5 0 4.6 2 4.6 4.7 0 4.3-3.8 7.7-8.6 11.3Z"
        fill="currentColor"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinejoin="round"
      />
    </svg>
  )
}

function Squiggle({ className, color = '#E07A5F' }: { className?: string; color?: string }) {
  return (
    <svg viewBox="0 0 160 10" fill="none" className={className} aria-hidden="true">
      <path
        d="M3 6 C 18 1, 30 9, 46 5 S 74 1, 90 6 S 118 9, 134 4 S 152 2, 158 6"
        stroke={color}
        strokeWidth="3.4"
        strokeLinecap="round"
      />
    </svg>
  )
}

function SheetHeader({
  template,
  pageIndex,
  totalPages,
  itemCount,
  dateRange,
  collection,
}: {
  template: PageTemplate
  pageIndex: number
  totalPages: number
  itemCount: number
  dateRange: string
  collection: string
}) {
  const pageNo = String(pageIndex + 1).padStart(2, '0')
  const totalNo = String(totalPages).padStart(2, '0')
  const collectionLabel = collection !== '默认' ? `${collection} 合集` : '默认合集'
  const metaText = [dateRange, `${itemCount} 个单词`].filter(Boolean).join(' · ')

  if (template.id === 'sage') {
    return (
      <div className="pointer-events-none absolute inset-x-0 top-0 h-[130px]">
        <span className={cn('absolute right-[38px] top-[10px] h-[20px] w-[92px] -rotate-[4deg] rounded-[3px] opacity-90 shadow-sm', template.tapeClass)} />
        <span className="absolute inset-x-0 top-[17px] text-center text-[9px] font-black tracking-[0.3em] text-ink/55">
          DAILY COLLECTION · 单词手账
        </span>
        <span
          className="absolute left-1/2 top-[35px] flex items-center gap-2 rounded-[12px] bg-ink px-5 py-2 text-paper shadow-[0_8px_18px_-10px_rgba(61,64,91,0.55)]"
          style={{ transform: 'translateX(-50%) rotate(-1.6deg)' }}
        >
          <Sparkle size={13} className="text-butter" />
          <span className="whitespace-nowrap font-display text-[30px] font-black uppercase leading-none tracking-[0.06em]">Daily Words</span>
          <Sparkle size={13} className="text-butter" />
        </span>
        <span className="absolute inset-x-0 top-[94px] flex items-center justify-center gap-1.5 text-[11px] font-bold tracking-wide text-ink-soft">
          <span>{metaText}</span>
          <span className="text-ink/25">·</span>
          <span className="max-w-[150px] truncate rounded-full bg-white/70 px-2 py-0.5 text-[9.5px]">{collectionLabel}</span>
        </span>
        <span className="absolute left-[24px] top-[30px] flex h-[56px] w-[56px] -rotate-[9deg] flex-col items-center justify-center rounded-full border-2 border-dashed border-ink/30 bg-white/45 font-display leading-none text-ink/70">
          <span className="text-[7px] font-bold tracking-[0.2em]">NO.</span>
          <span className="mt-0.5 text-[19px] font-black">{pageNo}</span>
          <span className="text-[6.5px] font-bold tracking-[0.14em] text-ink/45">/ {totalNo}</span>
        </span>
        <span className="absolute right-[22px] top-[42px] font-display text-[9px] font-bold uppercase tracking-[0.24em] text-ink/40 [writing-mode:vertical-rl]">
          Word Journal
        </span>
      </div>
    )
  }

  if (template.id === 'blush') {
    return (
      <div className="pointer-events-none absolute inset-x-0 top-0 h-[132px]">
        <span className={cn('absolute left-[30px] top-[2px] h-[20px] w-[92px] -rotate-[5deg] rounded-[3px] opacity-90 shadow-sm', template.tapeClass)} />
        <span className="absolute left-[34px] top-[24px] text-[9px] font-black tracking-[0.3em] text-ink/55">LITTLE THINGS · 单词手账</span>
        <h3 className="absolute left-[28px] top-[36px] whitespace-nowrap font-display text-[52px] leading-none tracking-[-0.035em] text-ink">
          <span className="font-medium italic">Little</span>{' '}
          <span className="relative inline-block font-black">
            <span className="absolute inset-x-[-5px] bottom-[5px] h-[16px] -rotate-[1.4deg] rounded-[4px] bg-butter/85" aria-hidden="true" />
            <span className="relative">Things</span>
          </span>
        </h3>
        <Squiggle className="absolute left-[36px] top-[92px] h-auto w-[150px]" color="#81B29A" />
        <span className="absolute left-[34px] top-[105px] text-[11px] font-bold tracking-wide text-ink-soft">{metaText}</span>
        <span className="absolute right-[27px] top-[26px] flex h-[70px] w-[70px] -rotate-[7deg] flex-col items-center justify-center rounded-full border-2 border-coral/50 bg-white/55 font-display leading-none text-ink/75 shadow-sm">
          <span className="text-[8px] font-bold tracking-[0.2em] text-ink/45">VOL.</span>
          <span className="mt-0.5 text-[23px] font-black">{pageNo}</span>
          <span className="text-[7px] font-bold tracking-[0.14em] text-ink/45">OF {totalNo}</span>
        </span>
        <span className="absolute right-[26px] top-[106px] max-w-[140px] truncate rounded-full bg-white/75 px-2.5 py-1 text-[9.5px] font-bold text-ink-soft shadow-sm">
          {collectionLabel}
        </span>
      </div>
    )
  }

  return (
    <div className="pointer-events-none absolute inset-x-0 top-0 h-[132px]">
      <span className={cn('absolute left-[250px] top-[-2px] h-[22px] w-[104px] rotate-[3deg] rounded-[3px] opacity-90 shadow-sm', template.tapeClass)} />
      <span className="absolute left-[30px] top-[21px] flex items-center gap-1.5 text-[9px] font-black tracking-[0.3em] text-ink/55">
        <Sparkle size={10} className="text-coral" />
        MY WORD JOURNAL
      </span>
      <h3 className="absolute left-[27px] top-[34px] whitespace-nowrap font-display text-[58px] font-black leading-[0.92] tracking-[-0.035em] text-ink">
        Word Notes
      </h3>
      <Squiggle className="absolute left-[32px] top-[92px] h-auto w-[184px]" color="#E07A5F" />
      <span className="absolute left-[30px] top-[103px] text-[11px] font-bold tracking-wide text-ink-soft">{metaText}</span>
      <span className="absolute right-[26px] top-[27px] flex h-[68px] w-[68px] rotate-[8deg] flex-col items-center justify-center rounded-full border-2 border-dashed border-ink/30 bg-white/45 text-center font-display leading-none text-ink/70">
        <span className="text-[8px] font-bold tracking-[0.22em]">PAGE</span>
        <span className="mt-0.5 text-[22px] font-black">{pageNo}</span>
        <span className="text-[7px] font-bold tracking-[0.16em] text-ink/45">/ {totalNo}</span>
      </span>
      <span className="absolute right-[26px] top-[103px] max-w-[150px] truncate rounded-full bg-white/75 px-2.5 py-1 text-[9.5px] font-bold text-ink-soft shadow-sm">
        {collectionLabel}
      </span>
    </div>
  )
}

function SheetDoodles({ template }: { template: PageTemplate }) {
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
      <span className="absolute inset-[10px] rounded-[24px] border border-white/55" />
      <Sparkle size={16} className={cn('absolute right-[16px] top-[140px] rotate-12 opacity-60', template.softText)} />
      <Sparkle size={14} className={cn('absolute left-[9px] top-[706px] -rotate-12 opacity-60', template.accentText)} />
      <Sparkle size={18} className={cn('absolute right-[12px] top-[778px] rotate-12 opacity-50', template.softText)} />
      <span className="absolute left-[272px] top-[128px] h-px w-[56px] -rotate-[8deg] bg-ink/10" />
      <span className="absolute right-[16px] top-[304px] h-[64px] w-px rotate-[14deg] bg-ink/10" />
      <span className="absolute left-[14px] top-[338px] h-[48px] w-px -rotate-[12deg] bg-ink/10" />
    </div>
  )
}

function SheetFooter({ pageIndex, totalPages }: { pageIndex: number; totalPages: number }) {
  const pageNo = String(pageIndex + 1).padStart(2, '0')
  const totalNo = String(totalPages).padStart(2, '0')
  return (
    <div className="pointer-events-none absolute inset-x-[30px] bottom-[15px] flex items-center justify-between text-[9px] font-bold uppercase tracking-[0.2em] text-ink/45">
      <span>WordJournal · 单词手账</span>
      <span className="flex items-center gap-1.5" aria-hidden="true">
        <span className="h-1 w-1 rounded-full bg-ink/25" />
        <span className="h-1 w-1 rounded-full bg-ink/15" />
        <span className="h-1 w-1 rounded-full bg-ink/25" />
      </span>
      <span>
        Page {pageNo} / {totalNo}
      </span>
    </div>
  )
}

function ItemVisual({
  item,
  iconSize,
  iconBoxClass,
  imgClass,
}: {
  item: JournalItem
  iconSize: number
  iconBoxClass: string
  imgClass: string
}) {
  if (item.image_url) {
    return (
      <img
        src={item.image_url}
        alt={`${item.word} 贴纸`}
        loading="eager"
        decoding="sync"
        draggable={false}
        className={cn('object-contain', imgClass)}
      />
    )
  }
  return (
    <span className={cn('flex items-center justify-center rounded-2xl border border-white/85 bg-white/70 shadow-sm', iconBoxClass)}>
      <WordIcon word={item.word} category={item.category} size={iconSize} strokeWidth={1.75} className="text-ink" />
    </span>
  )
}

interface CardBodyProps {
  item: JournalItem
  theme: StickerTheme
  meta: { label: string; en: string }
  order: number
  wordSize: string
  quoteText: string
  dateLabel: string
}

function PhotoCardBody({ item, theme, meta, order, wordSize, dateLabel }: CardBodyProps) {
  return (
    <>
      <span
        className={cn(
          'pointer-events-none absolute -top-[10px] left-1/2 z-10 h-[20px] w-[82px] -translate-x-1/2 -rotate-[3deg] rounded-[3px] opacity-95 shadow-sm',
          theme.tapeClass,
        )}
      />
      <span className="flex h-full w-full flex-col rounded-[16px] border border-white bg-white p-[8px] shadow-[0_12px_24px_-14px_rgba(61,64,91,0.42)]">
        <span className={cn('relative flex min-h-0 flex-1 flex-col overflow-hidden rounded-[10px] px-3 pb-2.5 pt-2.5', theme.bgClass)}>
          <span className="pointer-events-none absolute -right-6 -top-6 h-20 w-20 rounded-full bg-white/45" />
          <span className="relative flex items-center justify-between gap-2">
            <span className="flex h-7 w-7 items-center justify-center rounded-xl border border-white/80 bg-white/75 shadow-sm">
              <WordIcon word={item.word} category={item.category} size={14} strokeWidth={1.9} className="text-ink" />
            </span>
            <span className="rounded-full bg-white/65 px-2 py-0.5 text-[8.5px] font-black tracking-[0.12em] text-ink-soft">
              {String(order).padStart(2, '0')} · {meta.label}
            </span>
          </span>
          <span className="relative flex min-h-0 flex-1 items-center justify-center py-1.5">
            <ItemVisual
              item={item}
              iconSize={40}
              iconBoxClass="h-[74px] w-[74px] rounded-[22px] border-2 border-white/90"
              imgClass="max-h-full max-w-[92%] drop-shadow-[0_6px_8px_rgba(61,64,91,0.2)]"
            />
          </span>
          <span className={cn('relative block truncate font-display font-bold leading-none tracking-tight text-ink', wordSize)}>{item.word}</span>
          <span className="relative mt-1.5 flex min-w-0 items-center gap-1.5 whitespace-nowrap">
            {item.ipa ? <span className="shrink-0 text-[10px] font-semibold text-ink-soft">{item.ipa}</span> : null}
            <span className="truncate text-[13.5px] font-bold text-ink/85">{item.meaning}</span>
            <span className="ml-auto shrink-0 text-[9px] font-bold text-ink-soft/80">{dateLabel}</span>
          </span>
        </span>
      </span>
    </>
  )
}

function CutoutCardBody({ item, theme, meta, order, wordSize, dateLabel }: CardBodyProps) {
  return (
    <>
      <span
        className={cn(
          'pointer-events-none absolute -bottom-[8px] right-[14px] z-10 h-[17px] w-[68px] rotate-[4deg] rounded-[3px] opacity-90 shadow-sm',
          theme.tapeClass,
        )}
      />
      <span
        className={cn(
          'relative flex h-full w-full flex-col overflow-hidden rounded-[18px] border border-white/70 px-3 pb-3 pt-2.5 shadow-[0_10px_22px_-14px_rgba(61,64,91,0.42)]',
          theme.bgClass,
        )}
      >
        <span className="pointer-events-none absolute -bottom-10 -left-8 h-28 w-28 rounded-full bg-white/30" />
        <span className="relative flex items-center justify-between gap-2">
          <span className="flex h-7 w-7 -rotate-[6deg] items-center justify-center rounded-full border border-dashed border-ink/30 bg-white/60 font-display text-[10px] font-black text-ink/70">
            {String(order).padStart(2, '0')}
          </span>
          <span className="truncate rounded-full bg-white/70 px-2 py-0.5 text-[8.5px] font-bold tracking-wider text-ink-soft">
            {meta.label} · {meta.en}
          </span>
        </span>
        <span className="relative flex min-h-0 flex-1 items-center justify-center py-1">
          <ItemVisual
            item={item}
            iconSize={38}
            iconBoxClass="h-[64px] w-[64px]"
            imgClass="max-h-full max-w-[90%] drop-shadow-[0_6px_8px_rgba(61,64,91,0.2)]"
          />
        </span>
        <span className={cn('relative block truncate font-display font-bold leading-none tracking-tight text-ink', wordSize)}>{item.word}</span>
        <span className="relative mt-1.5 flex min-w-0 items-center gap-1.5 whitespace-nowrap">
          {item.ipa ? <span className="shrink-0 text-[9.5px] font-semibold text-ink-soft">{item.ipa}</span> : null}
          <span className="truncate text-[13px] font-bold text-ink/85">{item.meaning}</span>
          <span className="ml-auto shrink-0 text-[9px] font-bold text-ink-soft/80">{dateLabel}</span>
        </span>
      </span>
    </>
  )
}

function QuoteCardBody({ item, theme, meta, wordSize, quoteText, dateLabel }: CardBodyProps) {
  return (
    <>
      <span
        className={cn(
          'pointer-events-none absolute -top-[9px] left-[26px] z-10 h-[17px] w-[70px] -rotate-[8deg] rounded-[3px] opacity-95 shadow-sm',
          theme.tapeClass,
        )}
      />
      <span
        className="relative flex h-full w-full flex-col overflow-hidden rounded-[16px] border border-ink/10 bg-[#FFFDF8] px-3.5 pb-3 pt-3 shadow-[0_10px_22px_-14px_rgba(61,64,91,0.38)]"
        style={{
          backgroundImage: 'repeating-linear-gradient(180deg, transparent 0px, transparent 24px, rgba(61,64,91,0.07) 24px, rgba(61,64,91,0.07) 25px)',
        }}
      >
        <span className="relative flex items-center justify-between gap-2">
          <span className="flex items-center gap-1.5">
            <span className={cn('flex h-7 w-7 items-center justify-center rounded-xl', theme.chipClass)}>
              <WordIcon word={item.word} category={item.category} size={14} strokeWidth={1.9} />
            </span>
            <span className="text-[9px] font-black tracking-[0.16em] text-ink-soft">{meta.label}</span>
          </span>
          <span className="font-display text-[10px] font-bold text-ink-soft/80">{dateLabel}</span>
        </span>
        <span className="relative mt-1.5 flex min-h-0 flex-1 items-center justify-center">
          <ItemVisual
            item={item}
            iconSize={38}
            iconBoxClass="h-[64px] w-[64px]"
            imgClass="max-h-full max-w-[88%] drop-shadow-[0_6px_8px_rgba(61,64,91,0.2)]"
          />
        </span>
        <span className={cn('relative block truncate font-display font-bold leading-none tracking-tight text-ink', wordSize)}>
          <span className="squiggle">{item.word}</span>
        </span>
        <span className="relative mt-1.5 flex min-w-0 items-baseline gap-1.5 whitespace-nowrap">
          {item.ipa ? <span className="shrink-0 text-[10px] font-semibold text-ink-soft">{item.ipa}</span> : null}
          <span className="truncate text-[14px] font-extrabold text-ink/85">{item.meaning}</span>
        </span>
        {quoteText ? (
          <span className="relative mt-1.5 line-clamp-2 font-display text-[11px] italic leading-[1.4] text-ink-soft">{quoteText}</span>
        ) : null}
      </span>
    </>
  )
}

function HeroCardBody({ item, theme, meta, order, wordSize, quoteText, dateLabel }: CardBodyProps) {
  return (
    <>
      <span
        className={cn(
          'pointer-events-none absolute -top-[10px] right-[28px] z-10 h-[20px] w-[86px] rotate-[4deg] rounded-[3px] opacity-95 shadow-sm',
          theme.tapeClass,
        )}
      />
      <span className="relative flex h-full w-full flex-col rounded-[18px] border border-white bg-white p-[9px] shadow-[0_14px_28px_-16px_rgba(61,64,91,0.45)]">
        <span className={cn('relative flex min-h-0 flex-1 items-center justify-center overflow-hidden rounded-[11px] px-3 py-2', theme.bgClass)}>
          <span className="pointer-events-none absolute -right-8 -top-8 h-24 w-24 rounded-full bg-white/40" />
          <span className="pointer-events-none absolute -bottom-8 -left-6 h-20 w-20 rounded-full bg-white/25" />
          <ItemVisual
            item={item}
            iconSize={52}
            iconBoxClass="h-[92px] w-[92px] rounded-[26px] border-2 border-white/90"
            imgClass="max-h-full max-w-[90%] drop-shadow-[0_8px_10px_rgba(61,64,91,0.22)]"
          />
          <span className="absolute left-2.5 top-2.5 flex h-7 w-7 items-center justify-center rounded-full border border-white/85 bg-white/80 shadow-sm">
            <WordIcon word={item.word} category={item.category} size={14} strokeWidth={1.9} className="text-ink" />
          </span>
          <span className="absolute right-2.5 top-2.5 rounded-full bg-white/80 px-2 py-0.5 text-[8.5px] font-black tracking-[0.14em] text-ink-soft">
            {String(order).padStart(2, '0')}
          </span>
        </span>
        <span className="relative px-1.5 pb-1 pt-2">
          <span className="flex items-end justify-between gap-2">
            <span className={cn('block min-w-0 truncate font-display font-bold leading-none tracking-tight text-ink', wordSize)}>{item.word}</span>
            {item.ipa ? <span className="shrink-0 pb-0.5 text-[10px] font-semibold text-ink-soft">{item.ipa}</span> : null}
          </span>
          <span className="mt-1.5 flex items-center gap-2">
            <span className="truncate text-[15px] font-extrabold text-ink/85">{item.meaning}</span>
            <span className="ml-auto shrink-0 rounded-full bg-paper-2 px-2 py-0.5 text-[8.5px] font-bold text-ink-soft">
              {meta.label} · {dateLabel}
            </span>
          </span>
          {quoteText ? (
            <span className="mt-1.5 line-clamp-2 border-l-2 border-coral/45 pl-2 font-display text-[11px] italic leading-[1.4] text-ink-soft">
              {quoteText}
            </span>
          ) : null}
        </span>
      </span>
    </>
  )
}

function CollageCard({
  item,
  slot,
  order,
  single = false,
  editing,
  scale,
  onOpen,
  onMove,
  onSave,
}: {
  item: JournalItem
  slot: SlotBox
  order: number
  single?: boolean
  editing: boolean
  scale: number
  onOpen: (item: JournalItem) => void
  onMove: (id: number, x: number, y: number) => void
  onSave: (id: number, x: number, y: number, previousX: number, previousY: number) => void
}) {
  const theme = STICKER_THEME[item.color] ?? STICKER_THEME.butter
  const meta = categoryMeta(item.category)
  const note = item.note?.trim()
  const quoteText = single ? '' : note ? `“${note}”` : item.example?.trim() || ''
  const dateLabel = formatTime(item.created_at).slice(0, 5)
  const bodyProps: CardBodyProps = {
    item,
    theme,
    meta,
    order,
    wordSize: wordSizeClass(item.word, slot.variant),
    quoteText,
    dateLabel,
  }
  const { suppressClickRef, dragHandlers } = useSheetDrag({
    editing,
    scale,
    box: slot,
    onMove: (x, y) => onMove(item.id, x, y),
    onSave: (x, y, previousX, previousY) => onSave(item.id, x, y, previousX, previousY),
  })

  return (
    <div
      {...dragHandlers}
      data-collage-item={item.id}
      className={cn('absolute', editing && 'touch-none rounded-[18px] outline-2 outline-dashed outline-offset-4 outline-coral/55')}
      style={{ left: slot.x, top: slot.y, width: slot.w, height: slot.h, zIndex: slot.z, transform: `rotate(${slot.rot}deg)` }}
    >
      <button
        type="button"
        onClick={() => {
          if (!suppressClickRef.current) onOpen(item)
        }}
        aria-label={`${item.word}，${item.meaning}，点击查看词卡`}
        className={cn(
          'group relative block h-full w-full appearance-none rounded-[16px] text-left outline-none transition-transform duration-200 motion-reduce:transition-none',
          editing ? 'cursor-grab active:cursor-grabbing' : 'cursor-pointer hover:-translate-y-1 focus-visible:-translate-y-1',
        )}
      >
        {slot.variant === 'photo' ? <PhotoCardBody {...bodyProps} /> : null}
        {slot.variant === 'cutout' ? <CutoutCardBody {...bodyProps} /> : null}
        {slot.variant === 'quote' ? <QuoteCardBody {...bodyProps} /> : null}
        {slot.variant === 'hero' ? <HeroCardBody {...bodyProps} /> : null}
      </button>
    </div>
  )
}

function TextNoteCard({
  note,
  editing,
  scale,
  onChange,
  onSave,
  onDelete,
}: {
  note: JournalTextNote
  editing: boolean
  scale: number
  onChange: (id: string, changes: Partial<JournalTextNote>) => void
  onSave: () => void
  onDelete: (id: string) => void
}) {
  const { dragHandlers } = useSheetDrag({
    editing,
    scale,
    box: note,
    onMove: (x, y) => onChange(note.id, { x, y }),
    onSave: () => onSave(),
  })

  return (
    <div
      {...dragHandlers}
      data-text-note={note.id}
      className={cn(
        'absolute z-[8] flex flex-col rounded-[12px] border border-ink/10 bg-[#FFF7DE]/95 px-4 pb-3 pt-2 shadow-[0_10px_22px_-14px_rgba(61,64,91,0.42)]',
        editing && 'touch-none outline-2 outline-dashed outline-offset-4 outline-coral/55',
      )}
      style={{ left: note.x, top: note.y, width: note.w, height: note.h, transform: `rotate(${note.rot}deg)` }}
    >
      <span className="tape pointer-events-none absolute -top-[8px] left-1/2 h-[16px] w-[68px] -translate-x-1/2 -rotate-[3deg] rounded-[3px] opacity-90" />
      <div className={cn('flex h-5 shrink-0 items-center justify-between text-[8px] font-black tracking-[0.2em] text-ink/40', editing && 'cursor-grab')}>
        <span>NOTE · 今日手账</span>
        {editing ? (
          <button
            type="button"
            aria-label="删除文字便签"
            onPointerDown={(event) => event.stopPropagation()}
            onClick={() => onDelete(note.id)}
            className="flex h-5 w-5 items-center justify-center rounded-full text-ink-soft hover:bg-coral/15 hover:text-coral"
          >
            <X size={12} />
          </button>
        ) : null}
      </div>
      {editing ? (
        <textarea
          value={note.text}
          maxLength={500}
          aria-label="文字便签内容"
          onChange={(event) => onChange(note.id, { text: event.target.value })}
          onBlur={onSave}
          className="min-h-0 w-full flex-1 resize-none bg-transparent font-display text-[14px] italic leading-[1.5] text-ink/85 outline-none"
        />
      ) : (
        <div className="min-h-0 flex-1 overflow-hidden whitespace-pre-wrap font-display text-[14px] italic leading-[1.5] text-ink/85">{note.text}</div>
      )}
    </div>
  )
}

function SheetExtras({ items, template }: { items: JournalItem[]; template: PageTemplate }) {
  const first = items[0]
  if (!first) return null

  if (items.length === 1) {
    const note = first.note?.trim()
    const memo = note ? `“${note}”` : first.example?.trim() || '把喜欢的单词，一个一个贴进生活里。'
    return (
      <>
        <div className="absolute z-[4]" style={{ left: 84, top: 636, width: 432, height: 118, transform: 'rotate(1.2deg)' }}>
          <div className="relative flex h-full w-full flex-col justify-center overflow-hidden rounded-[14px] border border-ink/10 bg-white/85 px-5 py-3 shadow-[0_10px_22px_-14px_rgba(61,64,91,0.38)]">
            <span
              className={cn(
                'pointer-events-none absolute -top-[9px] left-[44px] h-[18px] w-[78px] -rotate-[5deg] rounded-[3px] opacity-95 shadow-sm',
                template.tapeClass,
              )}
            />
            <span className="font-display text-[10.5px] font-bold uppercase tracking-[0.2em] text-coral">Note · 手账摘记</span>
            <span className="mt-1.5 line-clamp-2 font-display text-[15px] italic leading-snug text-ink/85">{memo}</span>
            <span className="mt-2 text-[10px] font-bold text-ink-soft">
              收藏于 {formatTime(first.created_at)} · {first.collection.trim() || '默认'}合集
            </span>
          </div>
        </div>
        <Sparkle size={30} className={cn('absolute right-[42px] top-[116px] rotate-12 opacity-80', template.accentText)} />
        <HeartDoodle size={20} className={cn('absolute left-[40px] top-[700px] -rotate-12 opacity-75', template.accentText)} />
        <Squiggle className="absolute left-[44px] top-[746px] h-auto w-[92px]" color="#81B29A" />
      </>
    )
  }

  if (items.length === 2) {
    const note = first.note?.trim()
    const text = note ? `“${note}”` : first.example?.trim() || '慢慢收集，每一个喜欢的单词。'
    return (
      <>
        <div className="absolute z-[4]" style={{ left: 38, top: 566, width: 226, height: 132, transform: 'rotate(-2.4deg)' }}>
          <div className="relative flex h-full w-full flex-col justify-center overflow-hidden rounded-[12px] bg-[#FFF7DE] px-4 py-3 shadow-[0_10px_20px_-14px_rgba(61,64,91,0.35)]">
            <span className="tape pointer-events-none absolute -top-[8px] left-1/2 h-[17px] w-[70px] -translate-x-1/2 -rotate-[3deg] rounded-[3px] opacity-95" />
            <span className="text-[9px] font-black tracking-[0.22em] text-ink/45">TODAY · 今日手账</span>
            <span className="mt-1.5 line-clamp-3 font-display text-[13.5px] italic leading-[1.45] text-ink/85">{text}</span>
            <span className="mt-2 text-[9px] font-bold text-ink-soft">收藏于 {formatTime(first.created_at)}</span>
          </div>
        </div>
        <Sparkle size={26} className={cn('absolute left-[40px] top-[132px] -rotate-12 opacity-75', template.accentText)} />
        <HeartDoodle size={19} className={cn('absolute left-[120px] top-[726px] rotate-6 opacity-75', template.accentText)} />
        <Sparkle size={20} className={cn('absolute right-[24px] top-[700px] rotate-12 opacity-65', template.softText)} />
      </>
    )
  }

  if (items.length === 3) {
    return (
      <>
        <div className="absolute z-[4]" style={{ left: 26, top: 598, width: 110, height: 146, transform: 'rotate(-3deg)' }}>
          <div className="flex h-full w-full flex-col items-center justify-center rounded-[12px] border border-white/80 bg-white/70 px-3 text-center shadow-[0_10px_20px_-14px_rgba(61,64,91,0.35)]">
            <HeartDoodle size={22} className="text-coral/80" />
            <span className="mt-2 text-[11px] font-extrabold leading-[1.5] tracking-wide text-ink/75">把喜欢的单词贴进日常</span>
            <span className="mt-1.5 font-display text-[9px] italic text-ink-soft">keep collecting</span>
          </div>
        </div>
        <Sparkle size={26} className={cn('absolute right-[20px] top-[470px] rotate-12 opacity-75', template.accentText)} />
        <Sparkle size={18} className={cn('absolute left-[52px] top-[132px] -rotate-12 opacity-70', template.softText)} />
      </>
    )
  }

  return <Sparkle size={24} className={cn('absolute left-[282px] top-[396px] rotate-12 opacity-80', template.accentText)} />
}

export function JournalPageCard({
  items,
  pageIndex,
  totalPages,
  onOpenWord,
}: {
  items: JournalItem[]
  pageIndex: number
  totalPages: number
  onOpenWord: (item: JournalItem) => void
}) {
  const sheetRef = useRef<HTMLDivElement>(null)
  const frameRef = useRef<HTMLDivElement>(null)
  const [scale, setScale] = useState(1)
  const [exporting, setExporting] = useState(false)
  const [editing, setEditing] = useState(false)
  const [textNotes, setTextNotes] = useState<JournalTextNote[]>(() => loadTextNotes(pageIndex))
  const showToast = useAppStore((s) => s.showToast)

  const template = TEMPLATES[pageIndex % TEMPLATES.length]
  const slots = SLOT_LAYOUTS[Math.min(items.length, SHEET_ITEMS_PER_PAGE)] ?? SLOT_LAYOUTS[SHEET_ITEMS_PER_PAGE]
  const collection = items[0]?.collection?.trim() || '默认'
  const dateRange = dateRangeOf(items)
  const pageLabel = String(pageIndex + 1).padStart(2, '0')
  const totalNo = String(totalPages).padStart(2, '0')
  const [positionOverrides, setPositionOverrides] = useState<Record<number, { x: number; y: number }>>({})
  const pageSlots: Record<number, SlotBox> = Object.fromEntries(
    items.map((item, index) => {
      const base = slots[index]
      const hasCustomPosition = Math.abs(item.pos_x) > 0.01 || Math.abs(item.pos_y) > 0.01
      const saved = hasCustomPosition ? { ...base, x: item.pos_x, y: item.pos_y, rot: item.rotation } : base
      return [item.id, { ...saved, ...positionOverrides[item.id] }]
    }),
  )

  const moveWord = (id: number, x: number, y: number) => {
    setPositionOverrides((current) => ({ ...current, [id]: { x, y } }))
  }

  const saveWordPosition = async (id: number, x: number, y: number, previousX: number, previousY: number) => {
    try {
      await api.updateJournal(id, { pos_x: x, pos_y: y, rotation: pageSlots[id]?.rot ?? 0 })
      showToast({ message: '贴纸位置已保存', kind: 'success' })
    } catch {
      moveWord(id, previousX, previousY)
      showToast({ message: '位置保存失败，已恢复原排版', kind: 'error' })
    }
  }

  const changeTextNote = (id: string, changes: Partial<JournalTextNote>) => {
    setTextNotes((current) => current.map((note) => (note.id === id ? { ...note, ...changes } : note)))
  }

  const addTextNote = () => {
    const next = [
      ...textNotes,
      {
        id: `note-${Date.now()}`,
        x: 170,
        y: 390,
        w: 260,
        h: 118,
        rot: textNotes.length % 2 === 0 ? -1.5 : 1.5,
        text: '写点什么，留住这一刻……',
      },
    ].slice(-20)
    setTextNotes(next)
    saveTextNotes(pageIndex, next)
    setEditing(true)
    showToast({ message: '文字便签已添加，点击文字即可编辑', kind: 'success' })
  }

  const deleteTextNote = (id: string) => {
    const next = textNotes.filter((note) => note.id !== id)
    setTextNotes(next)
    saveTextNotes(pageIndex, next)
    showToast({ message: '文字便签已删除', kind: 'info' })
  }

  useLayoutEffect(() => {
    const frame = frameRef.current
    if (!frame) return
    const update = () => {
      const width = frame.clientWidth
      if (width > 0) setScale(Math.min(1, width / SHEET_WIDTH))
    }
    update()
    const observer = new ResizeObserver(update)
    observer.observe(frame)
    return () => observer.disconnect()
  }, [])

  const handleExport = async () => {
    const node = sheetRef.current
    if (!node || exporting) return
    const wasEditing = editing
    setExporting(true)
    setEditing(false)
    try {
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()))
      await waitForSheetImages(node)
      // 按需加载导出库，避免拖慢首屏
      const { toPng } = await import('html-to-image')
      const dataUrl = await toPng(node, {
        width: SHEET_WIDTH,
        height: SHEET_HEIGHT,
        pixelRatio: EXPORT_PIXEL_RATIO,
        backgroundColor: template.base,
        skipFonts: true,
        style: {
          width: `${SHEET_WIDTH}px`,
          height: `${SHEET_HEIGHT}px`,
          transform: 'none',
          margin: '0',
        },
      })
      const link = document.createElement('a')
      link.download = `wordjournal-page-${pageLabel}.png`
      link.href = dataUrl
      link.rel = 'noopener'
      document.body.appendChild(link)
      link.click()
      link.remove()
      showToast({ message: `已导出第 ${pageIndex + 1} 页 PNG`, kind: 'success' })
    } catch {
      showToast({ message: '导出图片失败，请稍后重试', kind: 'error' })
    } finally {
      setExporting(false)
      setEditing(wasEditing)
    }
  }

  return (
    <div className="flex w-full flex-col items-center" data-journal-page={pageIndex + 1}>
      <div className="mb-2 flex w-full max-w-[600px] flex-wrap items-center justify-between gap-2 px-1">
        <div className="flex min-w-0 items-center gap-2 text-xs font-bold text-ink-soft">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-white px-3 py-1 text-ink shadow-pill">
            <NotebookTabs size={13} className="text-coral" />
            手账页 {pageLabel}
            <span className="font-semibold text-ink-soft">/ {totalNo}</span>
          </span>
          <span className="hidden truncate sm:inline">{editing ? '拖动贴纸和文字 · 点击文字编辑' : '点击贴纸看单词 · 可自由排版'}</span>
        </div>
        <div className="flex flex-wrap items-center justify-end gap-1.5">
          <button
            type="button"
            data-layout-edit=""
            aria-pressed={editing}
            onClick={() => setEditing((current) => !current)}
            className={cn(
              'inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-2 text-xs font-bold shadow-pill transition-colors',
              editing ? 'border-ink bg-ink text-paper' : 'border-ink/10 bg-white text-ink hover:bg-butter/35',
            )}
          >
            {editing ? <Check size={14} /> : <Move size={14} className="text-coral" />}
            {editing ? '完成排版' : '自由排版'}
          </button>
          <button
            type="button"
            data-add-note=""
            onClick={addTextNote}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-ink/10 bg-white px-3 py-2 text-xs font-bold text-ink shadow-pill transition-colors hover:bg-butter/35"
          >
            <Type size={14} className="text-coral" />
            添加文字
          </button>
          <button
            type="button"
            disabled={exporting}
            onClick={() => void handleExport()}
            aria-label={`导出第 ${pageIndex + 1} 页图片`}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-ink/10 bg-white px-3.5 py-2 text-xs font-bold text-ink shadow-pill transition-colors hover:bg-butter/35 disabled:opacity-60"
          >
            {exporting ? <LoaderCircle size={14} className="animate-spin" /> : <ImageDown size={14} className="text-coral" />}
            {exporting ? '正在导出…' : '导出图片'}
          </button>
        </div>
      </div>

      <div ref={frameRef} className="w-full max-w-[600px]">
        <div
          className="relative mx-auto overflow-hidden rounded-[26px] bg-paper-2 shadow-[0_20px_44px_-22px_rgba(61,64,91,0.5),0_0_0_1px_rgba(61,64,91,0.08)]"
          style={{ width: SHEET_WIDTH * scale, height: SHEET_HEIGHT * scale }}
        >
          <div
            ref={sheetRef}
            data-journal-sheet=""
            className="absolute left-0 top-0 origin-top-left overflow-hidden text-left"
            style={{
              width: SHEET_WIDTH,
              height: SHEET_HEIGHT,
              transform: `scale(${scale})`,
              ...sheetBackgroundStyle(template),
            }}
          >
            <SheetDoodles template={template} />
            <SheetHeader
              template={template}
              pageIndex={pageIndex}
              totalPages={totalPages}
              itemCount={items.length}
              dateRange={dateRange}
              collection={collection}
            />
            {items.map((item, index) => (
              <CollageCard
                key={item.id}
                item={item}
                slot={pageSlots[item.id] ?? slots[index]}
                order={index + 1}
                single={items.length === 1}
                editing={editing}
                scale={scale}
                onOpen={onOpenWord}
                onMove={moveWord}
                onSave={(id, x, y, previousX, previousY) => void saveWordPosition(id, x, y, previousX, previousY)}
              />
            ))}
            {textNotes.map((note) => (
              <TextNoteCard
                key={note.id}
                note={note}
                editing={editing}
                scale={scale}
                onChange={changeTextNote}
                onSave={() => saveTextNotes(pageIndex, textNotes)}
                onDelete={deleteTextNote}
              />
            ))}
            <SheetExtras items={items} template={template} />
            <SheetFooter pageIndex={pageIndex} totalPages={totalPages} />
          </div>
        </div>
      </div>
    </div>
  )
}
