import { useInfiniteQuery, useMutation, useQuery, useQueryClient, type InfiniteData } from '@tanstack/react-query'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import {
  BookHeart,
  ChartColumn,
  ChevronDown,
  ChevronUp,
  GripHorizontal,
  GripVertical,
  LayoutGrid,
  LoaderCircle,
  NotebookTabs,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react'
import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent as ReactPointerEvent, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import { DoodleJournal } from '../../components/Doodles'
import { api } from '../../lib/api'
import { useDebouncedValue } from '../../lib/hooks'
import { STICKER_THEME } from '../../lib/stickerTheme'
import { WordIcon } from '../../components/WordIcon'
import type { JournalItem, JournalPage, WordItem } from '../../lib/types'
import { cn, formatTime, rotationFor } from '../../lib/utils'
import { useAppStore } from '../../store/useAppStore'
import { StatsPanel } from '../stats/StatsPanel'
import { JournalEditor } from './JournalEditor'

const DRAG_THRESHOLD = 6
const JOURNAL_VIEW_KEY = 'wj_journal_view'

type JournalView = 'editor' | 'cards'

function loadJournalView(): JournalView {
  try {
    return localStorage.getItem(JOURNAL_VIEW_KEY) === 'cards' ? 'cards' : 'editor'
  } catch {
    return 'editor'
  }
}

type DragState = {
  item: JournalItem
  pointerId: number
  x: number
  y: number
  offsetX: number
  offsetY: number
  width: number
}

type PendingDrag = {
  item: JournalItem
  pointerId: number
  startX: number
  startY: number
  el: HTMLDivElement
  offsetX: number
  offsetY: number
  width: number
}

/** 在已加载的缓存页里交换两张卡片的位置与 sort_order（乐观更新） */
function swapItemsInPages(
  data: InfiniteData<JournalPage> | undefined,
  aId: number,
  bId: number,
): InfiniteData<JournalPage> | undefined {
  if (!data) return data
  const slots: Array<{ page: number; index: number; item: JournalItem }> = []
  data.pages.forEach((page, pageIndex) => {
    page.items.forEach((item, index) => slots.push({ page: pageIndex, index, item }))
  })
  const ia = slots.findIndex((s) => s.item.id === aId)
  const ib = slots.findIndex((s) => s.item.id === bId)
  if (ia < 0 || ib < 0) return data
  const a = slots[ia]
  const b = slots[ib]
  const pages = data.pages.map((page) => ({ ...page, items: [...page.items] }))
  pages[a.page].items[a.index] = { ...b.item, sort_order: a.item.sort_order }
  pages[b.page].items[b.index] = { ...a.item, sort_order: b.item.sort_order }
  return { ...data, pages }
}

function findDropTargetId(x: number, y: number): number | null {
  const el = document.elementFromPoint(x, y)
  const card = el?.closest<HTMLElement>('[data-journal-id]')
  if (!card) return null
  const id = Number(card.dataset.journalId)
  return Number.isFinite(id) ? id : null
}

function JournalCardContent({ item }: { item: JournalItem }) {
  const theme = STICKER_THEME[item.color] ?? STICKER_THEME.butter
  return (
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
  )
}

function JournalCard({
  item,
  index,
  deleting,
  dragging,
  dropTarget,
  reduceMotion,
  onOpen,
  onDelete,
  onCardPointerDown,
  onHandlePointerDown,
  onHandleKeyDown,
}: {
  item: JournalItem
  index: number
  deleting: boolean
  dragging: boolean
  dropTarget: boolean
  reduceMotion: boolean
  onOpen: (item: JournalItem) => void
  onDelete: (item: JournalItem) => void
  onCardPointerDown: (e: ReactPointerEvent<HTMLDivElement>, item: JournalItem, el: HTMLDivElement) => void
  onHandlePointerDown: (e: ReactPointerEvent<HTMLButtonElement>, item: JournalItem, el: HTMLDivElement) => void
  onHandleKeyDown: (e: KeyboardEvent<HTMLButtonElement>, item: JournalItem) => void
}) {
  const rot = Math.max(-3.2, Math.min(3.2, Number.isFinite(item.rotation) ? item.rotation : rotationFor(item.word)))
  const rootRef = useRef<HTMLDivElement>(null)
  const [settled, setSettled] = useState(false)

  useEffect(() => {
    if (settled) return
    const timer = window.setTimeout(() => setSettled(true), Math.min(index, 11) * 30 + 450)
    return () => window.clearTimeout(timer)
  }, [index, settled])

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      onOpen(item)
    }
  }

  return (
    <motion.div
      ref={rootRef}
      layout
      data-journal-id={item.id}
      initial={reduceMotion ? false : { opacity: 0, y: 14, scale: 0.95 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, scale: 0.9 }}
      transition={
        reduceMotion
          ? { duration: 0 }
          : {
              default: {
                type: 'spring',
                stiffness: 340,
                damping: 28,
                delay: settled ? 0 : Math.min(index, 11) * 0.03,
              },
              layout: { type: 'spring', stiffness: 380, damping: 28 },
            }
      }
      onPointerDown={(e) => {
        if (!rootRef.current || (e.target as HTMLElement).closest('button')) return
        onCardPointerDown(e, item, rootRef.current)
      }}
      className={cn(
        'group relative touch-pan-y select-none transition-opacity duration-150 motion-reduce:transition-none',
        dragging && 'opacity-35',
      )}
    >
      <div
        role="button"
        tabIndex={0}
        onClick={() => onOpen(item)}
        onKeyDown={onKeyDown}
        aria-label={`${item.word}，${item.meaning}，点击查看词卡`}
        style={{ rotate: `${dropTarget ? 0 : rot}deg` }}
        className={cn(
          'relative cursor-pointer rounded-[22px] border border-white bg-white p-[6px] shadow-sticker transition-transform duration-200 motion-reduce:transition-none',
          !dropTarget && 'hover:-translate-y-1 hover:rotate-0',
          dropTarget &&
            '-translate-y-1 scale-[1.03] shadow-[0_0_0_4px_rgba(224,122,95,0.6),0_14px_28px_-10px_rgba(61,64,91,0.4)]',
          dragging && 'cursor-grabbing',
        )}
      >
        <JournalCardContent item={item} />
      </div>
      <button
        type="button"
        aria-label={`拖动 ${item.word} 交换位置`}
        title="拖动交换位置（方向键也可移动）"
        onPointerDown={(e) => {
          e.stopPropagation()
          if (!rootRef.current) return
          onHandlePointerDown(e, item, rootRef.current)
        }}
        onKeyDown={(e) => onHandleKeyDown(e, item)}
        onClick={(e) => e.stopPropagation()}
        className="absolute -left-1.5 -top-1.5 z-10 flex h-7 w-7 touch-none cursor-grab items-center justify-center rounded-full border border-white bg-white text-ink-soft shadow-pill transition-colors hover:bg-butter/50 hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-coral/60 active:cursor-grabbing"
      >
        <GripVertical size={14} />
      </button>
      <button
        type="button"
        aria-label={`从手账本移除 ${item.word}`}
        disabled={deleting}
        onPointerDown={(e) => e.stopPropagation()}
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
  const [view, setView] = useState<JournalView>(loadJournalView)
  const debouncedQ = useDebouncedValue(q, 250)
  const qc = useQueryClient()
  const reduceMotion = useReducedMotion() ?? false
  const journalKey = ['journal', debouncedQ, collection]

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: 0 })
  }, [debouncedQ, collection, view, scrollRef])

  const changeView = (next: JournalView) => {
    setView(next)
    try {
      localStorage.setItem(JOURNAL_VIEW_KEY, next)
    } catch {
      /* 隐私模式下忽略存储失败 */
    }
  }
  const showToast = useAppStore((s) => s.showToast)
  const closeDrawer = useAppStore((s) => s.closeDrawer)

  const statsQuery = useQuery({ queryKey: ['stats'], queryFn: api.stats, staleTime: 5000 })
  const collections = statsQuery.data?.collections ?? []

  const journalQuery = useInfiniteQuery({
    queryKey: journalKey,
    queryFn: ({ pageParam }) => api.journal({ cursor: pageParam, limit: 12, q: debouncedQ, collection }),
    initialPageParam: null as number | null,
    getNextPageParam: (last) => last.next_cursor ?? undefined,
    staleTime: 3000,
  })

  // 编辑器的卡池需要展示全部已收藏卡片，进入后自动补齐后续分页
  const { fetchNextPage, hasNextPage, isFetchingNextPage } = journalQuery
  useEffect(() => {
    if (view === 'editor' && hasNextPage && !isFetchingNextPage) {
      void fetchNextPage()
    }
  }, [view, hasNextPage, isFetchingNextPage, fetchNextPage])

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ['journal'] })
    qc.invalidateQueries({ queryKey: ['journalWords'] })
    qc.invalidateQueries({ queryKey: ['stats'] })
  }

  const items = journalQuery.data?.pages.flatMap((p) => p.items) ?? []
  const total = journalQuery.data?.pages[0]?.total ?? 0
  const filtering = Boolean(debouncedQ || collection)
  const itemsRef = useRef<JournalItem[]>(items)
  const focusGripRef = useRef<number | null>(null)
  useEffect(() => {
    itemsRef.current = items
    const focusId = focusGripRef.current
    if (focusId !== null) {
      focusGripRef.current = null
      const active = document.activeElement
      if (!active || active === document.body) {
        document
          .querySelector<HTMLButtonElement>(`[data-journal-id="${focusId}"] button[aria-label^="拖动"]`)
          ?.focus()
      }
    }
  })

  const [drag, setDrag] = useState<DragState | null>(null)
  const [dropTargetId, setDropTargetId] = useState<number | null>(null)
  const dragRef = useRef<DragState | null>(null)
  const pendingRef = useRef<PendingDrag | null>(null)
  const suppressOpenUntilRef = useRef(0)
  const swapPendingRef = useRef(false)
  const teardownRef = useRef<(() => void) | null>(null)

  useEffect(() => () => teardownRef.current?.(), [])

  const swapMut = useMutation({
    mutationFn: ({ a, b }: { a: JournalItem; b: JournalItem }) => api.swapJournal(a.id, b.id),
    onMutate: async ({ a, b }) => {
      await qc.cancelQueries({ queryKey: journalKey, exact: true })
      qc.setQueryData<InfiniteData<JournalPage>>(journalKey, (old) => swapItemsInPages(old, a.id, b.id))
      return { key: journalKey }
    },
    onSuccess: (data, { b }, ctx) => {
      if (ctx?.key) {
        const returned = new Map(data.items.map((it) => [it.id, it]))
        qc.setQueryData<InfiniteData<JournalPage>>(ctx.key, (old) => {
          if (!old) return old
          return {
            ...old,
            pages: old.pages.map((page) => ({
              ...page,
              items: page.items.map((it) => returned.get(it.id) ?? it),
            })),
          }
        })
      }
      // 其它搜索/合集视图标记过期但不立即重取，避免重置当前分页与滚动位置
      const currentKey = JSON.stringify(journalKey)
      qc.invalidateQueries({
        queryKey: ['journal'],
        refetchType: 'none',
        predicate: (query) => JSON.stringify(query.queryKey) !== currentKey,
      })
      showToast({ message: `已与「${b.word}」交换位置`, kind: 'success' })
    },
    onError: (_err, { a, b }, ctx) => {
      if (ctx?.key) {
        qc.setQueryData<InfiniteData<JournalPage>>(ctx.key, (old) => swapItemsInPages(old, a.id, b.id))
      }
      showToast({ message: '交换失败，请重试', kind: 'error' })
    },
    onSettled: () => {
      swapPendingRef.current = false
    },
  })

  const commitSwap = (a: JournalItem, b: JournalItem) => {
    if (a.id === b.id || swapPendingRef.current) return false
    const loaded = itemsRef.current
    if (!loaded.some((it) => it.id === a.id) || !loaded.some((it) => it.id === b.id)) return false
    swapPendingRef.current = true
    swapMut.mutate({ a, b })
    return true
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

  const openItem = (item: JournalItem) => {
    // 拖动结束后浏览器仍可能派发 click，短时间内拦掉，避免误开词卡
    if (performance.now() < suppressOpenUntilRef.current) return
    onOpenWord(item)
  }

  const handleKeyDown = (e: KeyboardEvent<HTMLButtonElement>, item: JournalItem) => {
    let dir = 0
    if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') dir = -1
    else if (e.key === 'ArrowRight' || e.key === 'ArrowDown') dir = 1
    else return
    e.preventDefault()
    const list = itemsRef.current
    const index = list.findIndex((it) => it.id === item.id)
    const other = index >= 0 ? list[index + dir] : undefined
    if (other && commitSwap(item, other)) focusGripRef.current = item.id
  }

  const beginDrag = (
    e: ReactPointerEvent<HTMLElement>,
    item: JournalItem,
    el: HTMLDivElement,
    fromHandle: boolean,
  ) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return
    // 触屏只允许从握把开始拖动，避免和抽屉滚动冲突
    if (!fromHandle && e.pointerType !== 'mouse') return
    if (pendingRef.current || dragRef.current) return

    const rect = el.getBoundingClientRect()
    const pointerId = e.pointerId
    const pending: PendingDrag = {
      item,
      pointerId,
      startX: e.clientX,
      startY: e.clientY,
      el,
      offsetX: e.clientX - rect.left,
      offsetY: e.clientY - rect.top,
      width: rect.width,
    }
    pendingRef.current = pending

    const onMove = (ev: PointerEvent) => {
      if (ev.pointerId !== pointerId) return
      const start = pendingRef.current
      if (!start) return
      const current = dragRef.current
      if (!current) {
        if (Math.hypot(ev.clientX - start.startX, ev.clientY - start.startY) <= DRAG_THRESHOLD) return
        try {
          start.el.setPointerCapture(pointerId)
        } catch {
          /* 合成事件可能没有活动指针 */
        }
        suppressOpenUntilRef.current = performance.now() + 5000
        const next: DragState = {
          item: start.item,
          pointerId,
          x: ev.clientX,
          y: ev.clientY,
          offsetX: start.offsetX,
          offsetY: start.offsetY,
          width: start.width,
        }
        dragRef.current = next
        setDrag(next)
      } else {
        const next = { ...current, x: ev.clientX, y: ev.clientY }
        dragRef.current = next
        setDrag(next)
      }
      const overId = findDropTargetId(ev.clientX, ev.clientY)
      const draggedId = (dragRef.current ?? start).item.id
      setDropTargetId(overId !== null && overId !== draggedId ? overId : null)
    }

    const finish = (evPointerId: number, point: { clientX: number; clientY: number } | null, cancelled: boolean) => {
      if (evPointerId !== pointerId) return
      cleanup()
      const current = dragRef.current
      const start = pendingRef.current
      pendingRef.current = null
      if (!current) return
      try {
        start?.el.releasePointerCapture(pointerId)
      } catch {
        /* ignore */
      }
      dragRef.current = null
      setDrag(null)
      setDropTargetId(null)
      suppressOpenUntilRef.current = performance.now() + 350
      if (cancelled || !point) return
      const targetId = findDropTargetId(point.clientX, point.clientY)
      if (targetId === null || targetId === current.item.id) return
      const other = itemsRef.current.find((it) => it.id === targetId)
      if (other) commitSwap(current.item, other)
    }

    const onUp = (ev: PointerEvent) => finish(ev.pointerId, ev, false)
    const onCancel = (ev: PointerEvent) => finish(ev.pointerId, null, true)
    const onBlur = () => finish(pointerId, null, true)
    const onKeyDown = (ev: globalThis.KeyboardEvent) => {
      if (ev.key === 'Escape' && dragRef.current) {
        ev.preventDefault()
        finish(pointerId, null, true)
      }
    }

    const cleanup = () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onCancel)
      window.removeEventListener('keydown', onKeyDown, true)
      window.removeEventListener('blur', onBlur)
      teardownRef.current = null
    }
    teardownRef.current = cleanup

    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onCancel)
    window.addEventListener('keydown', onKeyDown, true)
    window.addEventListener('blur', onBlur)
  }

  const loadMoreFooter = (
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
  )

  return (
    <div className="space-y-3.5">
      <div className="sticky top-0 z-10 -mx-1 flex flex-col gap-2.5 bg-[#FFFDF9]/95 px-1 pb-2 pt-1 backdrop-blur-sm">
        <div className="flex flex-wrap items-center gap-2">
          <label className="flex h-11 min-w-[200px] flex-1 items-center gap-2 rounded-full border border-ink/10 bg-white px-4 shadow-pill focus-within:border-coral/50 lg:max-w-sm">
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

          <div role="group" aria-label="手账视图" className="flex shrink-0 items-center gap-1 rounded-full bg-paper-2/90 p-1">
            <button
              type="button"
              aria-pressed={view === 'editor'}
              onClick={() => changeView('editor')}
              className={cn(
                'inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-bold transition-colors',
                view === 'editor' ? 'bg-ink text-paper shadow-pill' : 'text-ink-soft hover:text-ink',
              )}
            >
              <NotebookTabs size={14} />
              手账编辑
            </button>
            <button
              type="button"
              aria-pressed={view === 'cards'}
              onClick={() => changeView('cards')}
              className={cn(
                'inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-bold transition-colors',
                view === 'cards' ? 'bg-ink text-paper shadow-pill' : 'text-ink-soft hover:text-ink',
              )}
            >
              <LayoutGrid size={14} />
              收藏管理
            </button>
          </div>
        </div>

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

      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-1 text-[11px] font-bold text-ink-soft">
        <span>
          {filtering ? `筛选到 ${total} 条` : `共 ${total} 条手账贴纸`}
          {debouncedQ ? ` · 关键词「${debouncedQ}」` : ''}
        </span>
        {view === 'editor' ? (
          <span className="inline-flex items-center gap-1">
            <Sparkles size={12} aria-hidden="true" />
            勾选卡片 → 放入画布 → 预览并导出
          </span>
        ) : (
          <span className="inline-flex items-center gap-1">
            <GripVertical size={12} aria-hidden="true" />
            拖动卡片交换位置
            <span className="hidden md:inline">· 每页 12 条</span>
          </span>
        )}
      </div>

      {journalQuery.isLoading ? (
        view === 'editor' ? (
          <div className="space-y-4">
            <div className="shimmer h-52 rounded-[22px] border border-white" />
            <div className="shimmer mx-auto h-[420px] w-full max-w-[680px] rounded-[24px] border border-white" />
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
            {[0, 1, 2, 3, 4].map((i) => (
              <div key={i} className="shimmer h-[160px] rounded-[22px] border border-white" />
            ))}
          </div>
        )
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
      ) : view === 'editor' ? (
        <>
          <JournalEditor items={items} onOpenWord={openItem} />
          {journalQuery.isFetchingNextPage ? (
            <div className="flex justify-center text-[11px] font-bold text-ink-soft">
              <LoaderCircle size={14} className="mr-1.5 animate-spin" />
              正在加载全部收藏卡片…
            </div>
          ) : null}
        </>
      ) : (
        <>
          <motion.div layout className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
            <AnimatePresence initial={false}>
              {items.map((item, i) => (
                <JournalCard
                  key={item.id}
                  item={item}
                  index={i}
                  reduceMotion={reduceMotion}
                  deleting={deleteMut.isPending && deleteMut.variables?.id === item.id}
                  dragging={drag?.item.id === item.id}
                  dropTarget={dropTargetId === item.id}
                  onOpen={openItem}
                  onDelete={(it) => deleteMut.mutate(it)}
                  onCardPointerDown={(e, it, el) => beginDrag(e, it, el, false)}
                  onHandlePointerDown={(e, it, el) => beginDrag(e, it, el, true)}
                  onHandleKeyDown={handleKeyDown}
                />
              ))}
            </AnimatePresence>
          </motion.div>

          {loadMoreFooter}
        </>
      )}

      {drag
        ? createPortal(
            <div
              aria-hidden="true"
              data-journal-drag-ghost=""
              className="pointer-events-none fixed left-0 top-0 z-[90] will-change-transform"
              style={{
                width: drag.width,
                transform: `translate3d(${Math.round(drag.x - drag.offsetX)}px, ${Math.round(drag.y - drag.offsetY)}px, 0) rotate(${reduceMotion ? 0 : 3}deg) scale(1.04)`,
              }}
            >
              <div className="rounded-[22px] border border-white bg-white p-[6px] shadow-[0_26px_46px_-14px_rgba(61,64,91,0.55),0_0_0_2px_rgba(224,122,95,0.25)]">
                <JournalCardContent item={drag.item} />
              </div>
            </div>,
            document.body,
          )
        : null}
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
        className="fixed inset-x-0 bottom-0 z-50 flex h-[86vh] flex-col overflow-hidden rounded-t-[32px] border border-ink/10 bg-[#FFFDF9] shadow-[0_-24px_60px_-24px_rgba(61,64,91,0.45)] lg:z-50 lg:h-[min(740px,86vh)] lg:pb-[78px]"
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
