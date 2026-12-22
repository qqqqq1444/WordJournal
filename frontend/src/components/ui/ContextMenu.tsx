import { AnimatePresence, motion } from 'framer-motion'
import { Bookmark, BookmarkCheck, BookOpen, Check, FolderHeart, Palette, X } from 'lucide-react'
import { useEffect } from 'react'
import { useSavedWords, useSaveWord } from '../../lib/hooks'
import { STICKER_COLORS } from '../../lib/stickerTheme'
import type { StickerColor } from '../../lib/types'
import { defaultStickerColor, rotationFor } from '../../lib/utils'
import { useAppStore, type ContextMenuState } from '../../store/useAppStore'

function MenuBody({ menu }: { menu: ContextMenuState }) {
  const colorOverrides = useAppStore((s) => s.colorOverrides)
  const result = useAppStore((s) => s.result)
  const closeMenu = useAppStore((s) => s.closeMenu)
  const setSelectedWord = useAppStore((s) => s.setSelectedWord)
  const openDrawer = useAppStore((s) => s.openDrawer)
  const setStickerColor = useAppStore((s) => s.setStickerColor)
  const savedWords = useSavedWords()
  const saveWord = useSaveWord()
  const word = menu.word
  const saved = savedWords.has(word.word)
  const color: StickerColor = colorOverrides[word.word] ?? defaultStickerColor(word.category)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeMenu()
    }
    const onScroll = () => closeMenu()
    window.addEventListener('keydown', onKey)
    window.addEventListener('resize', onScroll)
    window.addEventListener('scroll', onScroll)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('resize', onScroll)
      window.removeEventListener('scroll', onScroll)
    }
  }, [closeMenu])

  const vw = typeof window !== 'undefined' ? window.innerWidth : 1280
  const vh = typeof window !== 'undefined' ? window.innerHeight : 720
  const left = Math.max(8, Math.min(menu.x, vw - 236))
  const top = Math.max(8, Math.min(menu.y, vh - 300))

  return (
    <>
      <div className="fixed inset-0 z-[65]" onPointerDown={closeMenu} onContextMenu={(e) => e.preventDefault()} />
      <motion.div
        initial={{ opacity: 0, scale: 0.94, y: -6 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.96, y: -4 }}
        transition={{ duration: 0.16, ease: 'easeOut' }}
        style={{ left, top, transformOrigin: 'top left' }}
        className="fixed z-[70] w-[228px] rounded-[22px] border border-ink/10 bg-white p-2 shadow-float"
        role="menu"
        aria-label={`${word.word} 的操作菜单`}
      >
        <div className="flex items-center gap-2 px-2 pb-2 pt-1">
          <span className="font-display text-[17px] font-bold leading-none text-ink">{word.word}</span>
          <span className="truncate text-xs text-ink-soft">{word.meaning}</span>
        </div>
        <div className="mx-2 mb-1 h-px bg-ink/8" />

        <button
          type="button"
          role="menuitem"
          onClick={() => {
            setSelectedWord(word)
            closeMenu()
          }}
          className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-sm font-bold text-ink transition-colors hover:bg-paper-2"
        >
          <BookOpen size={17} className="text-ink-soft" />
          查看词卡
        </button>

        {saved ? (
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              closeMenu()
              openDrawer('journal')
            }}
            className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-sm font-bold text-sage transition-colors hover:bg-sage/10"
          >
            <BookmarkCheck size={17} />
            已收藏 · 打开手账
          </button>
        ) : (
          <button
            type="button"
            role="menuitem"
            disabled={saveWord.isPending}
            onClick={() => {
              const imageUrl = word.crop_url || result?.sticker_url || result?.thumb_url || ''
              saveWord.mutate({ word: word.word, color, rotation: rotationFor(word.word, 0), image_url: imageUrl })
              closeMenu()
            }}
            className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-sm font-bold text-ink transition-colors hover:bg-paper-2 disabled:opacity-60"
          >
            <Bookmark size={17} className="text-coral" />
            {saveWord.isPending ? '正在收藏…' : '收藏到手账本'}
          </button>
        )}

        <div className="mx-2 my-1.5 h-px bg-ink/8" />
        <div className="flex items-center gap-2 px-2.5 py-1 text-[11px] font-bold tracking-wide text-ink-soft">
          <Palette size={14} />
          贴纸配色
        </div>
        <div className="flex items-center gap-2 px-2.5 pb-1.5 pt-1">
          {STICKER_COLORS.map((c) => (
            <button
              key={c.id}
              type="button"
              aria-label={`换成${c.label}配色`}
              onClick={() => {
                setStickerColor(word.word, c.id)
                closeMenu()
              }}
              className="flex h-7 w-7 items-center justify-center rounded-full border-2 transition-transform hover:scale-110"
              style={{ backgroundColor: c.swatch, borderColor: color === c.id ? '#3D405B' : 'rgba(255,255,255,0.9)' }}
            >
              {color === c.id ? <Check size={13} className={c.id === 'coral' ? 'text-white' : 'text-ink'} strokeWidth={3} /> : null}
            </button>
          ))}
        </div>

        <div className="mx-2 my-1 h-px bg-ink/8" />
        <button
          type="button"
          role="menuitem"
          onClick={() => {
            closeMenu()
            openDrawer('journal')
          }}
          className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-sm font-bold text-ink transition-colors hover:bg-paper-2"
        >
          <FolderHeart size={17} className="text-ink-soft" />
          打开手账本
        </button>
        <button
          type="button"
          role="menuitem"
          onClick={closeMenu}
          className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-sm font-semibold text-ink-soft transition-colors hover:bg-paper-2"
        >
          <X size={17} />
          关闭菜单
        </button>
      </motion.div>
    </>
  )
}

export function ContextMenu() {
  const menu = useAppStore((s) => s.menu)
  return (
    <AnimatePresence>
      {menu ? <MenuBody key={`${menu.word.word}-${menu.x}-${menu.y}`} menu={menu} /> : null}
    </AnimatePresence>
  )
}
