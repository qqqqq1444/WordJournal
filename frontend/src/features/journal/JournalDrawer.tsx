import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import {
  BookHeart,
  ChartColumn,
  ChevronDown,
  ChevronUp,
  GripHorizontal,
  LoaderCircle,
  RefreshCw,
  Search,
  Trash2,
  X,
} from 'lucide-react'
import { useEffect, useRef, useState, type KeyboardEvent, type RefObject } from 'react'
import { DoodleJournal } from '../../components/Doodles'
import { api } from '../../lib/api'
import { useDebouncedValue } from '../../lib/hooks'
import { STICKER_THEME } from '../../lib/stickerTheme'
import { WordIcon } from '../../components/WordIcon'
import type { JournalItem, WordItem } from '../../lib/types'
import { cn, formatTime, rotationFor } from '../../lib/utils'
import { useAppStore } from '../../store/useAppStore'
import { StatsPanel } from '../stats/StatsPanel'

function JournalCard({
  item,
  index,
  deleting,
  onOpen,
  onDelete,
}: {
  item: JournalItem
  index: number
  deleting: boolean
  onOpen: (item: JournalItem) => void
  onDelete: (item: JournalItem) => void
}) {
  const theme = STICKER_THEME[item.color] ?? STICKER_THEME.butter
  const rot = Math.max(-3.2, Math.min(3.2, Number.isFinite(item.rotation) ? item.rotation : rotationFor(item.word)))

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      onOpen(item)
    }
  }

  return (
    <motion.div
      layout
      initial={{ opacity: 0, y: 14, scale: 0.95 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, scale: 0.9 }}
      transition={{ delay: Math.min(index, 11) * 0.03, type: 'spring', stiffness: 300, damping: 24 }}
      className="group relative"
    >
      <div
        role="button"
        tabIndex={0}
        onClick={() => onOpen(item)}
        onKeyDown={onKeyDown}
        aria-label={`${item.word}，${item.meaning}，点击查看词卡`}
        style={{ rotate: `${rot}deg` }}
        className="relative cursor-pointer rounded-[22px] border border-white bg-white p-[6px] shadow-sticker transition-transform duration-200 hover:-translate-y-1 hover:rotate-0"
      >
        <div className={cn('relative flex min-h-[132px] flex-col overflow-hidden rounded-[16px] p-3', theme.bgClass)}>
          <span className={cn('absolute -top-1.5 left-1/2 h-4 w-12 -translate-x-1/2 -rotate-3 rounded-[3px] opacity-90', theme.tapeClass)} />
          <div className="flex items-start justify-between gap-1">
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-white/75">
              <WordIcon word={item.word} category={item.category} size={17} className="text-ink" strokeWidth={1.9} />
            </span>
            <span className="max-w-[72px] truncate rounded-full bg-white/70 px-2 py-0.5 text-[9px] font-bold text-ink-soft">
              {item.collection}
            </span>
          </div>
          {item.image_url ? (
            <div className="relative mt-1 flex h-[80px] items-center justify-center">
              <img
                src={item.image_url}
                alt={`${item.word} 贴纸`}
                loading="lazy"
                decoding="async"
                draggable={false}
                className="max-h-full max-w-[86%] object-contain drop-shadow-[0_6px_7px_rgba(61,64,91,0.2)]"
              />
            </div>
          ) : null}
          <div
            className={cn(
              'mt-2 whitespace-nowrap font-display font-bold leading-none text-ink',
              item.word.length >= 10 ? 'text-[17px]' : item.word.length >= 8 ? 'text-[19px]' : 'text-[21px]',
            )}
          >
            {item.word}
          </div>
          <div className="mt-1 text-xs font-bold text-ink/75">{item.meaning}</div>
          {item.note ? <div className="mt-1.5 line-clamp-2 text-[11px] italic leading-snug text-ink-soft">“{item.note}”</div> : null}
          <div className="mt-auto pt-2 text-[10px] font-semibold text-ink-soft/80">{formatTime(item.created_at)}</div>
        </div>
      </div>
      <button
        type="button"
        aria-label={`从手账本移除 ${item.word}`}
        disabled={deleting}
        onClick={(e) => {
          e.stopPropagation()
          onDelete(item)
        }}
        className="absolute -right-1.5 -top-1.5 z-10 flex h-7 w-7 items-center justify-center rounded-full border border-white bg-white text-ink-soft shadow-pill transition-colors hover:bg-coral hover:text-white disabled:opacity-50"
      >
        {deleting ? <LoaderCircle size={13} className="animate-spin" /> : <Trash2 size={13} />}
      </button>
    </motion.div>
  )
}

function JournalTab({
  onOpenWord,
  scrollRef,
}: {
  onOpenWord: (item: JournalItem) => void
  scrollRef: RefObject<HTMLDivElement | null>
}) {
  const [q, setQ] = useState('')
  const [collection, setCollection] = useState('')
  const debouncedQ = useDebouncedValue(q, 250)
  const qc = useQueryClient()

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: 0 })
  }, [debouncedQ, collection, scrollRef])
  const showToast = useAppStore((s) => s.showToast)
  const closeDrawer = useAppStore((s) => s.closeDrawer)

  const statsQuery = useQuery({ queryKey: ['stats'], queryFn: api.stats, staleTime: 5000 })
  const collections = statsQuery.data?.collections ?? []

  const journalQuery = useInfiniteQuery({
    queryKey: ['journal', debouncedQ, collection],
    queryFn: ({ pageParam }) => api.journal({ cursor: pageParam, limit: 12, q: debouncedQ, collection }),
    initialPageParam: null as number | null,
    getNextPageParam: (last) => last.next_cursor ?? undefined,
    staleTime: 3000,
  })

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ['journal'] })
    qc.invalidateQueries({ queryKey: ['journalWords'] })
    qc.invalidateQueries({ queryKey: ['stats'] })
  }

  const restoreMut = useMutation({
    mutationFn: (item: JournalItem) =>
      api.addJournal({
        word: item.word,
        image_url: item.image_url || undefined,
        note: item.note,
        collection: item.collection,
        color: item.color,
        rotation: item.rotation,
        pos_x: item.pos_x,
        pos_y: item.pos_y,
      }),
    onSuccess: (item) => {
      invalidate()
      showToast({ message: `已恢复「${item.word}」到手账本`, kind: 'success' })
    },
    onError: (e: Error) => showToast({ message: e.message || '恢复失败，请重试', kind: 'error' }),
  })

  const deleteMut = useMutation({
    mutationFn: (item: JournalItem) => api.deleteJournal(item.id),
    onSuccess: (_, item) => {
      invalidate()
      showToast({
        message: `已移除「${item.word}」`,
        kind: 'info',
        actionLabel: '撤销',
        onAction: () => restoreMut.mutate(item),
      })
    },
    onError: (e: Error) => showToast({ message: e.message || '移除失败，请重试', kind: 'error' }),
  })

  const items = journalQuery.data?.pages.flatMap((p) => p.items) ?? []
  const total = journalQuery.data?.pages[0]?.total ?? 0
  const filtering = Boolean(debouncedQ || collection)

  return (
    <div className="space-y-3.5">
      <div className="sticky top-0 z-10 -mx-1 flex flex-col gap-2.5 bg-[#FFFDF9]/95 px-1 pb-2 pt-1 backdrop-blur-sm lg:flex-row lg:items-center lg:justify-between">
        <label className="flex h-11 w-full items-center gap-2 rounded-full border border-ink/10 bg-white px-4 shadow-pill focus-within:border-coral/50 lg:max-w-sm">
          <Search size={17} className="shrink-0 text-ink-soft" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="搜索单词、笔记或合集…"
            className="h-full w-full bg-transparent text-sm font-semibold text-ink outline-none placeholder:text-ink-soft/60"
            aria-label="搜索手账本"
          />
          {q ? (
            <button
              type="button"
              aria-label="清空搜索"
              onClick={() => setQ('')}
              className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-ink-soft hover:bg-ink/5"
            >
              <X size={14} />
            </button>
          ) : null}
        </label>

        <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-0.5">
          <button
            type="button"
            onClick={() => setCollection('')}
            className={cn(
              'shrink-0 rounded-full px-3 py-1.5 text-xs font-bold transition-colors',
              collection === '' ? 'bg-ink text-paper' : 'bg-white/80 text-ink-soft hover:bg-butter/30',
            )}
          >
            全部
          </button>
          {collections.map((c) => (
            <button
              key={c.name}
              type="button"
              onClick={() => setCollection(collection === c.name ? '' : c.name)}
              className={cn(
                'shrink-0 rounded-full px-3 py-1.5 text-xs font-bold transition-colors',
                collection === c.name ? 'bg-ink text-paper' : 'bg-white/80 text-ink-soft hover:bg-butter/30',
              )}
            >
              {c.name} · {c.count}
            </button>
          ))}
        </div>
      </div>

      <div className="flex items-center justify-between px-1 text-[11px] font-bold text-ink-soft">
        <span>
          {filtering ? `筛选到 ${total} 条` : `共 ${total} 条手账贴纸`}
          {debouncedQ ? ` · 关键词「${debouncedQ}」` : ''}
        </span>
        <span className="hidden sm:inline">每页 12 条 · 游标分页</span>
      </div>

      {journalQuery.isLoading ? (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
          {[0, 1, 2, 3, 4].map((i) => (
            <div key={i} className="shimmer h-[160px] rounded-[22px] border border-white" />
          ))}
        </div>
      ) : journalQuery.isError ? (
        <div className="flex flex-col items-center gap-3 rounded-2xl border border-coral/20 bg-coral/[0.06] px-4 py-8 text-center">
          <p className="text-sm font-bold text-ink">手账本暂时翻不开</p>
          <p className="text-xs text-ink-soft">{(journalQuery.error as Error)?.message || '请检查后端服务后重试'}</p>
          <button
            type="button"
            onClick={() => journalQuery.refetch()}
            className="inline-flex items-center gap-1.5 rounded-full bg-white px-4 py-2 text-xs font-bold text-ink shadow-pill hover:bg-paper-2"
          >
            <RefreshCw size={14} />
            重试
          </button>
        </div>
      ) : items.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-6 text-center">
          <DoodleJournal className="w-36" />
          <h3 className="mt-2 text-base font-extrabold text-ink">
            {filtering ? '没有找到匹配的手账贴纸' : '手账本还是空的'}
          </h3>
          <p className="mt-1 text-xs leading-relaxed text-ink-soft">
            {filtering ? '换个关键词或合集试试。' : '去贴纸画布点开一张喜欢的贴纸，把它收藏进来吧。'}
          </p>
          {!filtering ? (
            <button
              type="button"
              onClick={closeDrawer}
              className="mt-3 rounded-full bg-coral px-4 py-2 text-xs font-bold text-white shadow-pill transition-colors hover:bg-[#d76f54]"
            >
              去贴一张
            </button>
          ) : null}
        </div>
      ) : (
        <>
          <motion.div layout className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
            <AnimatePresence initial={false}>
              {items.map((item, i) => (
                <JournalCard
                  key={item.id}
                  item={item}
                  index={i}
                  deleting={deleteMut.isPending && deleteMut.variables?.id === item.id}
                  onOpen={onOpenWord}
                  onDelete={(it) => deleteMut.mutate(it)}
                />
              ))}
            </AnimatePresence>
          </motion.div>

          <div className="flex justify-center pt-1">
            {journalQuery.hasNextPage ? (
              <button
                type="button"
                disabled={journalQuery.isFetchingNextPage}
                onClick={() => journalQuery.fetchNextPage()}
                className="inline-flex items-center gap-1.5 rounded-full border border-ink/10 bg-white px-5 py-2 text-xs font-bold text-ink shadow-pill transition-colors hover:bg-butter/30 disabled:opacity-60"
              >
                {journalQuery.isFetchingNextPage ? <LoaderCircle size={14} className="animate-spin" /> : null}
                {journalQuery.isFetchingNextPage ? '正在翻页…' : `加载更多（还有 ${Math.max(0, total - items.length)} 条）`}
              </button>
            ) : total > 12 ? (
              <span className="text-[11px] font-semibold text-ink-soft">已经翻到最后一页啦</span>
            ) : null}
          </div>
        </>
      )}
    </div>
  )
}

export function JournalDrawer() {
  const reduce = useReducedMotion()
  const drawerOpen = useAppStore((s) => s.drawerOpen)
  const drawerTab = useAppStore((s) => s.drawerTab)
  const openDrawer = useAppStore((s) => s.openDrawer)
  const closeDrawer = useAppStore((s) => s.closeDrawer)
  const setDrawerTab = useAppStore((s) => s.setDrawerTab)
  const setSelectedWord = useAppStore((s) => s.setSelectedWord)
  const scrollRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (drawerOpen) scrollRef.current?.scrollTo({ top: 0 })
  }, [drawerTab, drawerOpen])

  const statsQuery = useQuery({ queryKey: ['stats'], queryFn: api.stats, staleTime: 5000 })
  const savedCount = statsQuery.data?.saved_total ?? 0

  const openWord = (item: JournalItem) => {
    const word: WordItem = {
      word: item.word,
      ipa: item.ipa,
      meaning: item.meaning,
      pos: item.pos,
      example: item.example,
      category: item.category,
      confidence: 1,
      bbox: [0, 0, 0, 0],
      crop_url: item.image_url || undefined,
    }
    setSelectedWord(word)
  }

  return (
    <>
      {/* 展开时的背景遮罩 */}
      <AnimatePresence>
        {drawerOpen ? (
          <motion.div
            className="fixed inset-0 z-40 bg-ink/25"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            onClick={closeDrawer}
          />
        ) : null}
      </AnimatePresence>

      {/* 桌面端常驻底栏 */}
      <div className="pointer-events-none fixed inset-x-0 bottom-0 z-[60] hidden h-[78px] lg:block">
        <div className="paper-card pointer-events-auto mx-auto flex h-full max-w-[1500px] items-center justify-between gap-4 rounded-t-[28px] border-b-0 px-8">
          <button
            type="button"
            onClick={() => openDrawer('journal')}
            className="flex min-w-0 items-center gap-2.5 text-left"
          >
            <GripHorizontal size={18} className="text-ink-soft/50" />
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-butter/60">
              <BookHeart size={20} className="text-ink" />
            </span>
            <span className="min-w-0">
              <span className="flex items-center gap-2 text-base font-extrabold leading-none text-ink">
                我的手账本
                <span className="rounded-full bg-coral/15 px-2 py-0.5 text-[10px] font-extrabold text-coral">{savedCount}</span>
              </span>
              <span className="mt-1 block truncate text-[11px] font-semibold text-ink-soft">
                点击展开，翻翻收藏的单词贴纸
              </span>
            </span>
          </button>

          <div className="flex items-center gap-1 rounded-full bg-paper-2/80 p-1">
            <button
              type="button"
              onClick={() => openDrawer('journal')}
              className={cn(
                'inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-sm font-bold transition-colors',
                drawerOpen && drawerTab === 'journal' ? 'bg-ink text-paper shadow-pill' : 'text-ink-soft hover:text-ink',
              )}
            >
              <BookHeart size={15} />
              手账本
            </button>
            <button
              type="button"
              onClick={() => openDrawer('stats')}
              className={cn(
                'inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-sm font-bold transition-colors',
                drawerOpen && drawerTab === 'stats' ? 'bg-ink text-paper shadow-pill' : 'text-ink-soft hover:text-ink',
              )}
            >
              <ChartColumn size={15} />
              统计
            </button>
          </div>

          <button
            type="button"
            onClick={() => (drawerOpen ? closeDrawer() : openDrawer('journal'))}
            className="inline-flex items-center gap-1.5 rounded-full border border-ink/10 bg-white px-4 py-2 text-sm font-bold text-ink shadow-pill transition-colors hover:bg-butter/35"
          >
            {drawerOpen ? '收起' : '展开手账本'}
            {drawerOpen ? <ChevronDown size={16} /> : <ChevronUp size={16} />}
          </button>
        </div>
      </div>

      {/* 抽屉面板：只做 translateY 位移动画 */}
      <motion.section
        aria-label="我的手账本"
        aria-hidden={!drawerOpen}
        inert={!drawerOpen}
        initial={false}
        animate={{ y: drawerOpen ? '0%' : '100%' }}
        transition={reduce ? { duration: 0 } : { type: 'spring', stiffness: 280, damping: 32 }}
        style={{ pointerEvents: drawerOpen ? 'auto' : 'none' }}
        className="fixed inset-x-0 bottom-0 z-50 flex h-[86vh] flex-col overflow-hidden rounded-t-[32px] border border-ink/10 bg-[#FFFDF9] shadow-[0_-24px_60px_-24px_rgba(61,64,91,0.45)] lg:z-50 lg:h-[min(560px,78vh)] lg:pb-[78px]"
      >
        <div className="mx-auto mt-2.5 h-1.5 w-11 shrink-0 rounded-full bg-ink/15 lg:hidden" />

        <div className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-2.5 px-5 pb-3 pt-3 sm:px-8 sm:pt-5">
          <div className="flex shrink-0 items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-2xl bg-sage/30">
              {drawerTab === 'journal' ? <BookHeart size={18} className="text-ink" /> : <ChartColumn size={18} className="text-ink" />}
            </span>
            <div>
              <h2 className="text-lg font-extrabold leading-none tracking-wide text-ink">
                {drawerTab === 'journal' ? '我的手账本' : '手账统计'}
              </h2>
              <p className="mt-1 font-display text-[10px] font-semibold uppercase tracking-[0.26em] text-ink-soft">
                {drawerTab === 'journal' ? 'My Journal' : 'Insights'}
              </p>
            </div>
          </div>

          <div className="flex min-w-[210px] flex-1 items-center justify-between gap-2 sm:justify-end">
            <div className="flex shrink-0 items-center gap-1 rounded-full bg-paper-2/90 p-1">
              <button
                type="button"
                onClick={() => setDrawerTab('journal')}
                className={cn(
                  'inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 py-1.5 text-xs font-bold transition-colors sm:px-4 sm:py-2 sm:text-sm',
                  drawerTab === 'journal' ? 'bg-ink text-paper shadow-pill' : 'text-ink-soft hover:text-ink',
                )}
              >
                <BookHeart size={14} className="shrink-0" />
                手账本
              </button>
              <button
                type="button"
                onClick={() => setDrawerTab('stats')}
                className={cn(
                  'inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 py-1.5 text-xs font-bold transition-colors sm:px-4 sm:py-2 sm:text-sm',
                  drawerTab === 'stats' ? 'bg-ink text-paper shadow-pill' : 'text-ink-soft hover:text-ink',
                )}
              >
                <ChartColumn size={14} className="shrink-0" />
                统计
              </button>
            </div>
            <button
              type="button"
              aria-label="收起手账本"
              onClick={closeDrawer}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-ink/8 bg-white text-ink-soft shadow-pill transition-colors hover:bg-paper-2 hover:text-ink"
            >
              <X size={17} />
            </button>
          </div>
        </div>

        <div ref={scrollRef} className="nice-scroll flex-1 overflow-y-auto px-5 pb-6 sm:px-8">
          {drawerTab === 'journal' ? (
            <JournalTab onOpenWord={openWord} scrollRef={scrollRef} />
          ) : (
            <StatsPanel stats={statsQuery.data} loading={statsQuery.isLoading} />
          )}
        </div>
      </motion.section>
    </>
  )
}
