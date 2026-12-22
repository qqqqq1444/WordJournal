import { motion, useReducedMotion } from 'framer-motion'
import { BookmarkCheck } from 'lucide-react'
import { useRef, type KeyboardEvent, type MouseEvent as ReactMouseEvent, type PointerEvent } from 'react'
import { WordIcon } from '../WordIcon'
import { STICKER_THEME } from '../../lib/stickerTheme'
import type { StickerColor, WordItem } from '../../lib/types'
import { categoryMeta, cn, rotationFor } from '../../lib/utils'

interface StickerProps {
  word: WordItem
  index: number
  color: StickerColor
  saved: boolean
  onOpen: (word: WordItem) => void
  onMenu: (word: WordItem, x: number, y: number) => void
  onHover: (word: string | null) => void
}

const LONG_PRESS_MS = 480

export function Sticker({ word, index, color, saved, onOpen, onMenu, onHover }: StickerProps) {
  const reduce = useReducedMotion()
  const theme = STICKER_THEME[color]
  const meta = categoryMeta(word.category)
  const rot = rotationFor(word.word, index)
  const wordLen = word.word.length
  const wordSize = wordLen >= 11 ? 'text-[18px]' : wordLen >= 9 ? 'text-[20px]' : wordLen >= 7 ? 'text-[23px]' : 'text-[26px]'
  const timerRef = useRef<number | null>(null)
  const startRef = useRef({ x: 0, y: 0 })
  const suppressClick = useRef(false)

  const clearTimer = () => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current)
      timerRef.current = null
    }
  }

  const handlePointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return
    startRef.current = { x: e.clientX, y: e.clientY }
    suppressClick.current = false
    clearTimer()
    const px = e.clientX
    const py = e.clientY
    timerRef.current = window.setTimeout(() => {
      timerRef.current = null
      suppressClick.current = true
      onMenu(word, px, py)
      try {
        navigator.vibrate?.(8)
      } catch {
        /* ignore */
      }
    }, LONG_PRESS_MS)
  }

  const handlePointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (timerRef.current === null) return
    if (Math.abs(e.clientX - startRef.current.x) > 10 || Math.abs(e.clientY - startRef.current.y) > 10) {
      clearTimer()
    }
  }

  const handlePointerUp = () => clearTimer()

  const handleClick = () => {
    if (suppressClick.current) {
      suppressClick.current = false
      return
    }
    onOpen(word)
  }

  const handleContextMenu = (e: ReactMouseEvent<HTMLDivElement>) => {
    e.preventDefault()
    clearTimer()
    onMenu(word, e.clientX, e.clientY)
  }

  const handleKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      onOpen(word)
    } else if (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10')) {
      e.preventDefault()
      const r = e.currentTarget.getBoundingClientRect()
      onMenu(word, r.left + r.width / 2, r.top + r.height / 2)
    }
  }

  return (
    <motion.div
      layout
      initial={reduce ? { opacity: 0 } : { opacity: 0, y: 26, scale: 0.84, rotate: rot - 4 }}
      animate={{ opacity: 1, y: 0, scale: 1, rotate: rot }}
      exit={{ opacity: 0, scale: 0.86, transition: { duration: 0.16 } }}
      whileHover={reduce ? undefined : { y: -6, scale: 1.03, rotate: 0 }}
      whileTap={reduce ? undefined : { scale: 0.95 }}
      transition={{ type: 'spring', stiffness: 270, damping: 20, delay: reduce ? 0 : Math.min(index, 10) * 0.07 }}
      className="group relative z-0 hover:z-20"
      onPointerEnter={() => onHover(word.word)}
      onPointerLeave={() => {
        clearTimer()
        onHover(null)
      }}
    >
      <div
        role="button"
        tabIndex={0}
        aria-label={`${word.word}，${word.meaning}。点击查看词卡，长按或右键打开菜单`}
        className="relative cursor-pointer select-none rounded-[26px] border border-white bg-white p-[7px] shadow-sticker outline-none"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onClick={handleClick}
        onContextMenu={handleContextMenu}
        onKeyDown={handleKeyDown}
      >
        <div className={cn('relative flex min-h-[178px] flex-col overflow-hidden rounded-[19px] px-4 pb-3.5 pt-5', theme.bgClass)}>
          {/* 纸面柔光 */}
          <span className="pointer-events-none absolute -right-8 -top-8 h-28 w-28 rounded-full bg-white/40" />
          <span className="pointer-events-none absolute -bottom-10 -left-8 h-24 w-24 rounded-full bg-white/25" />

          {/* 邮票角标 */}
          <span className="absolute right-3 top-3 flex h-9 w-9 rotate-6 items-center justify-center rounded-full border-2 border-dashed border-ink/20 bg-white/55 text-[8px] font-black uppercase leading-[1.05] tracking-wider text-ink/55">
            {saved ? '★' : 'NEW'}
          </span>

          {word.crop_url ? (
            <div className="relative mb-2.5 mt-1 flex h-[104px] items-center justify-center overflow-hidden rounded-[15px] border-2 border-white bg-white/70 p-1.5 shadow-sm">
              <img
                src={word.crop_url}
                alt={`${word.word} 单词贴纸`}
                loading="lazy"
                decoding="async"
                draggable={false}
                className="max-h-full max-w-full object-contain drop-shadow-[0_5px_6px_rgba(61,64,91,0.18)]"
              />
            </div>
          ) : null}

          <div className="relative flex items-center gap-2.5 pr-8">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-white bg-white/75 shadow-sm">
              <WordIcon word={word.word} category={word.category} size={22} strokeWidth={1.9} className="text-ink" />
            </span>
            <div className="min-w-0">
              <div className={cn('whitespace-nowrap font-display font-bold leading-none tracking-tight text-ink', wordSize)}>
                {word.word}
              </div>
              <div className="mt-1.5 truncate text-[11px] font-medium tracking-wide text-ink-soft">{word.ipa || '—'}</div>
            </div>
          </div>

          <div className="relative mt-3 text-[15px] font-bold text-ink/85">{word.meaning}</div>

          <div className="relative mt-auto flex items-center justify-between gap-2 pt-3">
            <span className="rounded-full bg-white/70 px-2 py-0.5 text-[10px] font-bold tracking-wider text-ink-soft">
              {meta.label} · {meta.en}
            </span>
            {saved ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-white/85 px-2 py-0.5 text-[10px] font-bold text-coral">
                <BookmarkCheck size={12} />
                已收藏
              </span>
            ) : null}
          </div>
        </div>

        {/* 胶带 */}
        <span
          className={cn(
            'pointer-events-none absolute -top-2.5 left-1/2 h-5 w-16 -translate-x-1/2 -rotate-3 rounded-[3px] opacity-90',
            theme.tapeClass,
          )}
        />
      </div>
    </motion.div>
  )
}
