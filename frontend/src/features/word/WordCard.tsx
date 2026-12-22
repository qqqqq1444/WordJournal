import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { Bookmark, BookmarkCheck, Check, Quote, Sparkles, Volume2, VolumeX, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { WordIcon } from '../../components/WordIcon'
import { useSaveWord, useSavedWords } from '../../lib/hooks'
import { STICKER_COLORS, STICKER_THEME } from '../../lib/stickerTheme'
import { isSpoken, speakWord, stopSpeaking, ttsSupported } from '../../lib/tts'
import type { WordItem } from '../../lib/types'
import { categoryMeta, cn, defaultStickerColor, rotationFor } from '../../lib/utils'
import { useAppStore } from '../../store/useAppStore'
import { Waveform } from './Waveform'

function WordCardModal({ word }: { word: WordItem }) {
  const reduce = useReducedMotion()
  const setSelectedWord = useAppStore((s) => s.setSelectedWord)
  const colorOverrides = useAppStore((s) => s.colorOverrides)
  const setStickerColor = useAppStore((s) => s.setStickerColor)
  const openDrawer = useAppStore((s) => s.openDrawer)
  const showToast = useAppStore((s) => s.showToast)
  const savedWords = useSavedWords()
  const saveWord = useSaveWord()

  const saved = savedWords.has(word.word)
  const color = colorOverrides[word.word] ?? defaultStickerColor(word.category)
  const theme = STICKER_THEME[color]
  const meta = categoryMeta(word.category)

  const [speaking, setSpeaking] = useState(false)
  const [spoken, setSpoken] = useState(() => isSpoken(word.word))
  const speakTimer = useRef<number | null>(null)
  const result = useAppStore((s) => s.result)

  const close = () => {
    stopSpeaking()
    setSelectedWord(null)
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        stopSpeaking()
        setSelectedWord(null)
      }
    }
    window.addEventListener('keydown', onKey)
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      window.removeEventListener('keydown', onKey)
      document.body.style.overflow = prevOverflow
      stopSpeaking()
      if (speakTimer.current) window.clearTimeout(speakTimer.current)
    }
  }, [setSelectedWord])

  const handleSpeak = async () => {
    if (speaking) {
      stopSpeaking()
      setSpeaking(false)
      return
    }
    if (!ttsSupported()) {
      showToast({ message: '当前浏览器不支持语音朗读，请换用 Edge / Chrome', kind: 'info' })
      return
    }
    setSpeaking(true)
    if (speakTimer.current) window.clearTimeout(speakTimer.current)
    speakTimer.current = window.setTimeout(() => setSpeaking(false), 5200)
    const ok = await speakWord(word.word, {
      onStart: () => setSpeaking(true),
      onEnd: () => {
        setSpeaking(false)
        setSpoken(true)
        if (speakTimer.current) window.clearTimeout(speakTimer.current)
      },
    })
    if (!ok) setSpeaking(false)
  }

  const handleSave = () => {
    if (saved) {
      close()
      openDrawer('journal')
      return
    }
    if (saveWord.isPending) return
    const imageUrl = word.crop_url || result?.sticker_url || result?.thumb_url || ''
    saveWord.mutate({ word: word.word, color, rotation: rotationFor(word.word, 0), image_url: imageUrl })
  }

  return (
    <motion.div
      className="fixed inset-0 z-[60] flex items-end justify-center sm:items-center sm:p-6"
      initial={{ opacity: 1 }}
      exit={{ opacity: 1 }}
    >
      <motion.div
        className="absolute inset-0 bg-ink/40 backdrop-blur-[2px]"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.2 }}
        onClick={close}
      />

      <motion.div
        role="dialog"
        aria-modal="true"
        aria-label={`${word.word} 词卡`}
        className="nice-scroll relative max-h-[92vh] w-full overflow-y-auto rounded-t-[34px] sm:max-h-[88vh] sm:max-w-[470px] sm:rounded-[34px]"
        initial={reduce ? { opacity: 0 } : { opacity: 0, y: 56, scale: 0.9, rotate: -1.5 }}
        animate={{ opacity: 1, y: 0, scale: 1, rotate: 0 }}
        exit={reduce ? { opacity: 0 } : { opacity: 0, y: 40, scale: 0.94, rotate: 1 }}
        transition={{ type: 'spring', stiffness: 300, damping: 26 }}
      >
        <div className="paper-card relative overflow-hidden rounded-t-[34px] bg-white/95 p-6 pb-7 sm:rounded-[34px] sm:p-7">
          {/* 顶部胶带 */}
          <span className={cn('tape absolute left-1/2 top-0 h-6 w-24 -translate-x-1/2 -translate-y-2 rotate-[-2deg] rounded-b-[4px] opacity-90', theme.tapeClass)} />
          {/* 背景淡色团 */}
          <span className={cn('pointer-events-none absolute -right-16 -top-16 h-52 w-52 rounded-full opacity-60', theme.bgClass)} />

          <button
            type="button"
            aria-label="关闭词卡"
            onClick={close}
            className="absolute right-4 top-4 z-10 flex h-9 w-9 items-center justify-center rounded-full bg-white/85 text-ink-soft shadow-pill transition-colors hover:bg-paper-2 hover:text-ink"
          >
            <X size={18} />
          </button>

          <div className="relative flex items-center gap-2 pt-1">
            <span className={cn('inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-bold tracking-wider', theme.chipClass)}>
              <WordIcon word={word.word} category={word.category} size={13} strokeWidth={2.1} />
              {meta.label} · {meta.en}
            </span>
            <span className="font-display text-[11px] uppercase tracking-[0.26em] text-ink-soft">Word Card</span>
          </div>

          <div className="relative mt-5">
            <h2 className="break-words font-display text-[52px] font-bold leading-[0.95] tracking-tight text-ink sm:text-[58px]">
              <span className="squiggle">{word.word}</span>
            </h2>
            <div className="mt-4 flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center rounded-full border border-ink/10 bg-butter/45 px-3.5 py-1.5 text-[15px] font-bold tracking-wide text-ink">
                {word.ipa || '—'}
              </span>
              {word.pos ? (
                <span className="inline-flex items-center rounded-full bg-paper-2 px-3 py-1.5 text-xs font-bold text-ink-soft">
                  {word.pos}
                </span>
              ) : null}
              {word.confidence ? (
                <span className="ml-auto inline-flex items-center gap-1 text-[11px] font-bold text-ink-soft">
                  <Sparkles size={12} className="text-butter" />
                  {Math.round(word.confidence * 100)}%
                </span>
              ) : null}
            </div>
          </div>

          {word.crop_url ? (
            <div className="relative mt-4 flex h-44 items-center justify-center overflow-hidden rounded-2xl border-2 border-white bg-paper-2/60 shadow-pill">
              <img
                src={word.crop_url}
                alt={`${word.word} 主体贴纸`}
                loading="lazy"
                decoding="async"
                draggable={false}
                className="max-h-[152px] max-w-[82%] object-contain drop-shadow-[0_8px_10px_rgba(61,64,91,0.18)]"
              />
            </div>
          ) : null}

          <div className="relative mt-5">
            <div className="text-[27px] font-extrabold leading-snug tracking-wide text-ink">{word.meaning}</div>
          </div>

          {word.example ? (
            <div className="relative mt-4 rounded-2xl border border-ink/8 bg-paper-2/70 px-4 py-3.5">
              <Quote size={15} className="absolute left-3 top-3 text-coral/60" />
              <p className="pl-6 font-display text-[16px] italic leading-relaxed text-ink/85">{word.example}</p>
            </div>
          ) : null}

          {/* 发音 */}
          <div className="relative mt-5 flex items-center gap-3">
            <motion.button
              type="button"
              onClick={handleSpeak}
              whileTap={{ scale: 0.94 }}
              whileHover={{ y: -1.5 }}
              className={cn(
                'inline-flex h-12 flex-1 items-center justify-center gap-2.5 rounded-full px-5 text-[15px] font-bold text-white shadow-[0_4px_0_-1px_rgba(176,86,64,0.5)] transition-colors',
                speaking ? 'bg-ink' : 'bg-coral hover:bg-[#d76f54]',
              )}
              aria-label={speaking ? '停止发音' : `朗读 ${word.word}`}
            >
              {speaking ? <VolumeX size={19} /> : <Volume2 size={19} />}
              <span>{speaking ? '停止发音' : '听发音'}</span>
              <Waveform active={speaking} className="text-white/95" />
            </motion.button>
            <div className="hidden w-[86px] shrink-0 text-right text-[11px] font-semibold leading-tight text-ink-soft sm:block">
              {spoken ? '已加入播放记录' : '浏览器本地发音'}
            </div>
          </div>

          {/* 配色 */}
          <div className="relative mt-5 flex items-center justify-between rounded-2xl bg-paper-2/70 px-4 py-3">
            <span className="text-xs font-bold tracking-wide text-ink-soft">贴纸配色</span>
            <div className="flex items-center gap-2">
              {STICKER_COLORS.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  aria-label={`${c.label}配色`}
                  title={c.label}
                  onClick={() => setStickerColor(word.word, c.id)}
                  className="flex h-8 w-8 items-center justify-center rounded-full border-2 transition-transform hover:scale-110"
                  style={{ backgroundColor: c.swatch, borderColor: color === c.id ? '#3D405B' : 'rgba(255,255,255,0.95)' }}
                >
                  {color === c.id ? (
                    <Check size={14} strokeWidth={3} className={c.id === 'coral' ? 'text-white' : 'text-ink'} />
                  ) : null}
                </button>
              ))}
            </div>
          </div>

          {/* 收藏 */}
          <motion.button
            type="button"
            onClick={handleSave}
            disabled={saveWord.isPending}
            whileTap={{ scale: 0.97 }}
            whileHover={{ y: -1.5 }}
            className={cn(
              'relative mt-5 flex h-[54px] w-full items-center justify-center gap-2.5 rounded-full text-base font-bold tracking-wide transition-colors disabled:opacity-60',
              saved
                ? 'border border-sage/30 bg-sage/15 text-ink hover:bg-sage/25'
                : 'bg-ink text-paper shadow-[0_4px_0_-1px_rgba(30,32,48,0.5)] hover:bg-ink/90',
            )}
          >
            {saved ? <BookmarkCheck size={20} className="text-sage" /> : <Bookmark size={20} />}
            {saveWord.isPending ? '正在贴进手账…' : saved ? '已收藏 · 查看手账本' : '收藏到手账本'}
          </motion.button>

          <p className="relative mt-3 text-center text-[11px] font-semibold text-ink-soft">
            提示：长按或右键任意贴纸，也能快速收藏与换色
          </p>
        </div>
      </motion.div>
    </motion.div>
  )
}

export function WordCard() {
  const word = useAppStore((s) => s.selectedWord)
  return <AnimatePresence>{word ? <WordCardModal key={word.word} word={word} /> : null}</AnimatePresence>
}
