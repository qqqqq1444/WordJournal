import { useMutation, useQueryClient } from '@tanstack/react-query'
import {
  ArrowDown,
  ArrowUp,
  Check,
  Download,
  GripVertical,
  ImageDown,
  LoaderCircle,
  Plus,
  Printer,
  RotateCcw,
  Trash2,
  Type,
  X,
} from 'lucide-react'
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type DragEvent,
} from 'react'
import { createPortal } from 'react-dom'
import { WordIcon } from '../../components/WordIcon'
import { api } from '../../lib/api'
import { STICKER_THEME } from '../../lib/stickerTheme'
import type { JournalItem } from '../../lib/types'
import { cn } from '../../lib/utils'
import { useAppStore } from '../../store/useAppStore'

const STORAGE_KEY = 'wj_journal_editor_v1'
const EXPORT_WIDTH = 680

type EditorEntry =
  | { kind: 'card'; key: string; journalId: number }
  | { kind: 'text'; key: string; text: string }

type ExportPreview = { url: string; width: number; height: number }

function loadEntries(): EditorEntry[] {
  try {
    const value = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]') as unknown
    if (!Array.isArray(value)) return []
    return value.flatMap((entry): EditorEntry[] => {
      if (!entry || typeof entry !== 'object') return []
      const candidate = entry as Partial<EditorEntry>
      if (candidate.kind === 'card' && typeof candidate.key === 'string' && Number.isInteger(candidate.journalId)) {
        return [{ kind: 'card', key: candidate.key, journalId: Number(candidate.journalId) }]
      }
      if (candidate.kind === 'text' && typeof candidate.key === 'string' && typeof candidate.text === 'string') {
        return [{ kind: 'text', key: candidate.key, text: candidate.text.slice(0, 1000) }]
      }
      return []
    })
  } catch {
    return []
  }
}

function waitForImages(node: HTMLElement) {
  const images = Array.from(node.querySelectorAll('img'))
  return Promise.all(
    images.map((image) => {
      if (image.complete && image.naturalWidth > 0) return Promise.resolve()
      return new Promise<void>((resolve) => {
        const done = () => resolve()
        image.addEventListener('load', done, { once: true })
        image.addEventListener('error', done, { once: true })
      })
    }),
  )
}

function EntryControls({
  label,
  first,
  last,
  exporting,
  onMove,
  onRemove,
}: {
  label: string
  first: boolean
  last: boolean
  exporting: boolean
  onMove: (direction: -1 | 1) => void
  onRemove: () => void
}) {
  if (exporting) return null
  return (
    <div className="absolute -right-2 -top-2 z-10 flex items-center gap-1 rounded-full border border-ink/10 bg-white p-1 shadow-pill">
      <span className="flex h-7 w-7 cursor-grab items-center justify-center text-ink-soft" title="拖动排序">
        <GripVertical size={14} />
      </span>
      <button
        type="button"
        aria-label={`上移 ${label}`}
        disabled={first}
        onClick={() => onMove(-1)}
        className="flex h-7 w-7 items-center justify-center rounded-full text-ink-soft hover:bg-butter/40 hover:text-ink disabled:opacity-25"
      >
        <ArrowUp size={13} />
      </button>
      <button
        type="button"
        aria-label={`下移 ${label}`}
        disabled={last}
        onClick={() => onMove(1)}
        className="flex h-7 w-7 items-center justify-center rounded-full text-ink-soft hover:bg-butter/40 hover:text-ink disabled:opacity-25"
      >
        <ArrowDown size={13} />
      </button>
      <button
        type="button"
        aria-label={`从画布移除 ${label}`}
        onClick={onRemove}
        className="flex h-7 w-7 items-center justify-center rounded-full text-ink-soft hover:bg-coral/15 hover:text-coral"
      >
        <Trash2 size={13} />
      </button>
    </div>
  )
}

function CanvasCard({
  item,
  first,
  last,
  exporting,
  onMove,
  onRemove,
  onOpen,
}: {
  item: JournalItem
  first: boolean
  last: boolean
  exporting: boolean
  onMove: (direction: -1 | 1) => void
  onRemove: () => void
  onOpen: (item: JournalItem) => void
}) {
  const [note, setNote] = useState(item.note)
  const [savedNote, setSavedNote] = useState(item.note)
  const queryClient = useQueryClient()
  const showToast = useAppStore((s) => s.showToast)
  const theme = STICKER_THEME[item.color] ?? STICKER_THEME.butter

  const noteMutation = useMutation({
    mutationFn: (value: string) => api.updateJournal(item.id, { note: value }),
    onSuccess: () => {
      setSavedNote(note)
      queryClient.invalidateQueries({ queryKey: ['journal'] })
      showToast({ message: `已保存「${item.word}」的文字备注`, kind: 'success' })
    },
    onError: () => showToast({ message: '备注保存失败，请重试', kind: 'error' }),
  })

  return (
    <div className={cn('relative rounded-[20px] border border-white/90 p-5 shadow-[0_12px_28px_-20px_rgba(61,64,91,0.5)]', theme.bgClass)}>
      <span className={cn('tape absolute -top-2 left-10 h-5 w-20 -rotate-3 rounded-[3px] opacity-85', theme.tapeClass)} />
      <EntryControls
        label={item.word}
        first={first}
        last={last}
        exporting={exporting}
        onMove={onMove}
        onRemove={onRemove}
      />
      <div className="flex flex-col gap-4 sm:flex-row">
        <button
          type="button"
          onClick={() => onOpen(item)}
          aria-label={`${item.word}，${item.meaning}，点击查看词卡`}
          className="flex h-[132px] w-full shrink-0 items-center justify-center rounded-[16px] bg-white/75 p-3 sm:w-[156px]"
        >
          {item.image_url ? (
            <img
              src={item.image_url}
              alt={`${item.word} 贴纸`}
              loading="eager"
              decoding="sync"
              draggable={false}
              className="max-h-full max-w-full object-contain drop-shadow-[0_7px_9px_rgba(61,64,91,0.2)]"
            />
          ) : (
            <WordIcon word={item.word} category={item.category} size={52} className="text-ink" />
          )}
        </button>
        <div className="min-w-0 flex-1 pt-1">
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <span className="font-display text-[32px] font-bold leading-none text-ink">{item.word}</span>
            <span className="font-display text-[12px] italic text-ink-soft">{item.ipa}</span>
          </div>
          <div className="mt-2 text-sm font-bold text-ink/80">{item.meaning}</div>
          <p className="mt-2 font-display text-[12px] italic leading-relaxed text-ink-soft">{item.example}</p>
        </div>
      </div>
      <div className="mt-4 rounded-[12px] border border-dashed border-ink/15 bg-white/55 px-3 py-2">
        <span className="mb-1 block text-[9px] font-black tracking-[0.18em] text-ink/45">WORD NOTE · 单词备注</span>
        {exporting ? (
          <div className="min-h-6 whitespace-pre-wrap font-display text-[14px] italic leading-relaxed text-ink/85">{note}</div>
        ) : (
          <textarea
            value={note}
            maxLength={500}
            rows={2}
            aria-label={`${item.word} 的卡片备注`}
            placeholder="给这张卡片写一句备注……"
            onChange={(event) => setNote(event.target.value)}
            onBlur={() => {
              if (note !== savedNote && !noteMutation.isPending) noteMutation.mutate(note)
            }}
            className="w-full resize-none bg-transparent font-display text-[14px] italic leading-relaxed text-ink/85 outline-none placeholder:text-ink-soft/45"
          />
        )}
      </div>
    </div>
  )
}

function PoolCard({
  item,
  selected,
  inCanvas,
  onToggle,
}: {
  item: JournalItem
  selected: boolean
  inCanvas: boolean
  onToggle: () => void
}) {
  return (
    <button
      type="button"
      data-pool-card={item.id}
      aria-pressed={selected}
      aria-label={`选择卡片 ${item.word}`}
      onClick={onToggle}
      className={cn(
        'relative min-w-0 rounded-[16px] border p-3 text-left transition-all',
        selected ? 'border-coral bg-coral/[0.08] shadow-[0_0_0_2px_rgba(224,122,95,0.18)]' : 'border-ink/10 bg-white hover:-translate-y-0.5 hover:border-coral/35',
      )}
    >
      <span
        className={cn(
          'absolute right-2 top-2 flex h-5 w-5 items-center justify-center rounded-full border',
          selected ? 'border-coral bg-coral text-white' : 'border-ink/20 bg-white text-transparent',
        )}
      >
        <Check size={12} strokeWidth={3} />
      </span>
      <span className="block pr-6 font-display text-lg font-bold text-ink">{item.word}</span>
      <span className="mt-1 block truncate text-[11px] font-semibold text-ink-soft">{item.meaning}</span>
      <span className={cn('mt-2 inline-block rounded-full px-2 py-0.5 text-[9px] font-bold', inCanvas ? 'bg-sage/25 text-ink' : 'bg-paper-2 text-ink-soft')}>
        {inCanvas ? '已在画布' : '待加入'}
      </span>
    </button>
  )
}

export function JournalEditor({
  items,
  onOpenWord,
}: {
  items: JournalItem[]
  onOpenWord: (item: JournalItem) => void
}) {
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set())
  const [entries, setEntries] = useState<EditorEntry[]>(loadEntries)
  const [exporting, setExporting] = useState(false)
  const [preview, setPreview] = useState<ExportPreview | null>(null)
  const [dragKey, setDragKey] = useState<string | null>(null)
  const [scale, setScale] = useState(1)
  const [canvasHeight, setCanvasHeight] = useState(420)
  const [todayLabel] = useState(() => new Date().toLocaleDateString('zh-CN'))
  const frameRef = useRef<HTMLDivElement>(null)
  const exportRef = useRef<HTMLDivElement>(null)
  const showToast = useAppStore((s) => s.showToast)

  const itemMap = new Map(items.map((item) => [item.id, item]))
  const canvasIds = new Set(entries.flatMap((entry) => (entry.kind === 'card' ? [entry.journalId] : [])))
  const cardCount = entries.filter((entry) => entry.kind === 'card').length
  const textCount = entries.length - cardCount
  const visibleEntries = entries.reduce<Array<{ entry: EditorEntry; item: JournalItem | null }>>((result, entry) => {
    if (entry.kind === 'text') result.push({ entry, item: null })
    else {
      const item = itemMap.get(entry.journalId)
      if (item) result.push({ entry, item })
    }
    return result
  }, [])

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(entries))
    } catch {
      /* 隐私模式或存储满时仍保留当前会话 */
    }
  }, [entries])

  useLayoutEffect(() => {
    const frame = frameRef.current
    const canvas = exportRef.current
    if (!frame || !canvas) return
    const update = () => {
      setScale(Math.min(1, frame.clientWidth / EXPORT_WIDTH))
      setCanvasHeight(Math.max(360, canvas.scrollHeight))
    }
    update()
    const observer = new ResizeObserver(update)
    observer.observe(frame)
    observer.observe(canvas)
    return () => observer.disconnect()
  }, [])

  const toggleSelected = (id: number) => {
    setSelectedIds((current) => {
      const next = new Set(current)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const addSelected = () => {
    const additions = items.filter((item) => selectedIds.has(item.id) && !canvasIds.has(item.id))
    if (additions.length === 0) {
      showToast({ message: selectedIds.size ? '选中的卡片已经在画布里了' : '请先勾选想用的卡片', kind: 'info' })
      return
    }
    setEntries((current) => [
      ...current,
      ...additions.map((item): EditorEntry => ({ kind: 'card', key: `card-${item.id}`, journalId: item.id })),
    ])
    setSelectedIds(new Set())
    showToast({ message: `已把 ${additions.length} 张卡片放进预览画布`, kind: 'success' })
  }

  const addText = () => {
    const key = `text-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
    setEntries((current) => [...current, { kind: 'text', key, text: '' }])
    showToast({ message: '已添加空白手写便签，点击即可输入', kind: 'success' })
  }

  const removeEntry = (key: string) => setEntries((current) => current.filter((entry) => entry.key !== key))

  const moveEntry = (key: string, direction: -1 | 1) => {
    setEntries((current) => {
      const index = current.findIndex((entry) => entry.key === key)
      const target = index + direction
      if (index < 0 || target < 0 || target >= current.length) return current
      const next = [...current]
      const [entry] = next.splice(index, 1)
      next.splice(target, 0, entry)
      return next
    })
  }

  const dropEntry = (event: DragEvent<HTMLElement>, targetKey: string) => {
    event.preventDefault()
    if (!dragKey || dragKey === targetKey) return
    setEntries((current) => {
      const from = current.findIndex((entry) => entry.key === dragKey)
      const to = current.findIndex((entry) => entry.key === targetKey)
      if (from < 0 || to < 0) return current
      const next = [...current]
      const [entry] = next.splice(from, 1)
      next.splice(to, 0, entry)
      return next
    })
    setDragKey(null)
  }

  const createPreview = async () => {
    const node = exportRef.current
    if (!node || exporting || visibleEntries.length === 0) return
    setExporting(true)
    try {
      await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())))
      await waitForImages(node)
      const { toPng } = await import('html-to-image')
      const height = Math.max(360, node.scrollHeight)
      const url = await toPng(node, {
        width: EXPORT_WIDTH,
        height,
        pixelRatio: 2,
        backgroundColor: '#F7EFE6',
        skipFonts: true,
        style: {
          width: `${EXPORT_WIDTH}px`,
          height: `${height}px`,
          minHeight: '0',
          transform: 'none',
          margin: '0',
        },
      })
      setPreview({ url, width: EXPORT_WIDTH * 2, height: height * 2 })
    } catch {
      showToast({ message: '预览生成失败，请稍后重试', kind: 'error' })
    } finally {
      setExporting(false)
    }
  }

  const downloadPreview = () => {
    if (!preview) return
    const link = document.createElement('a')
    link.download = `wordjournal-selected-${new Date().toISOString().slice(0, 10)}.png`
    link.href = preview.url
    link.rel = 'noopener'
    document.body.appendChild(link)
    link.click()
    link.remove()
    showToast({ message: '手账长图已下载', kind: 'success' })
  }

  const printPreview = () => {
    if (!preview) return
    const frame = document.createElement('iframe')
    frame.setAttribute('aria-hidden', 'true')
    frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden'
    document.body.appendChild(frame)
    const cleanup = () => window.setTimeout(() => frame.remove(), 1000)
    frame.onload = () => {
      const image = frame.contentDocument?.querySelector('img')
      if (!image) {
        cleanup()
        return
      }
      const startPrint = () => {
        frame.contentWindow?.focus()
        frame.contentWindow?.print()
        cleanup()
      }
      if (image.complete) startPrint()
      else image.addEventListener('load', startPrint, { once: true })
    }
    frame.srcdoc = `<!doctype html><html><head><meta charset="utf-8"><title>单词手账打印</title><style>@page{margin:8mm}html,body{margin:0;padding:0}img{display:block;width:100%;height:auto}</style></head><body><img src="${preview.url}" alt="单词手账长图"></body></html>`
  }

  return (
    <div className="space-y-5" data-journal-editor="">
      <section aria-label="已收藏卡片卡池" className="rounded-[22px] border border-ink/10 bg-paper-2/45 p-3.5 sm:p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-extrabold text-ink">手账素材 · 已收藏卡池</h3>
            <p className="mt-1 text-[11px] font-semibold text-ink-soft">收藏只进入卡池；勾选后才会放进手账画布，不会自动生成长图。</p>
          </div>
          <span className="rounded-full bg-white px-3 py-1 text-[11px] font-bold text-coral shadow-pill">已选 {selectedIds.size} 张</span>
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setSelectedIds(new Set(items.map((item) => item.id)))}
            className="rounded-full border border-ink/10 bg-white px-3 py-1.5 text-[11px] font-bold text-ink hover:bg-butter/30"
          >
            全选当前 {items.length} 张
          </button>
          <button
            type="button"
            onClick={() => setSelectedIds(new Set())}
            className="rounded-full border border-ink/10 bg-white px-3 py-1.5 text-[11px] font-bold text-ink hover:bg-butter/30"
          >
            取消选择
          </button>
          <button
            type="button"
            data-add-selected=""
            onClick={addSelected}
            className="inline-flex items-center gap-1.5 rounded-full bg-ink px-4 py-1.5 text-[11px] font-bold text-paper shadow-pill hover:bg-ink/90"
          >
            <Plus size={13} />
            放入预览画布
          </button>
        </div>
        <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
          {items.map((item) => (
            <PoolCard
              key={item.id}
              item={item}
              selected={selectedIds.has(item.id)}
              inCanvas={canvasIds.has(item.id)}
              onToggle={() => toggleSelected(item.id)}
            />
          ))}
        </div>
      </section>

      <section aria-label="手账预览画布" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 px-1">
          <div>
            <h3 className="text-sm font-extrabold text-ink">预览画布</h3>
            <p className="mt-1 text-[11px] font-semibold text-ink-soft">拖动卡片或便签排序，也可用上下箭头；移除画布不会删除收藏。</p>
          </div>
          <span className="text-[11px] font-bold text-ink-soft">{cardCount} 张卡片 · {textCount} 个文字块</span>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            data-add-editor-text=""
            onClick={addText}
            className="inline-flex items-center gap-1.5 rounded-full border border-ink/10 bg-white px-3.5 py-2 text-xs font-bold text-ink shadow-pill hover:bg-butter/30"
          >
            <Type size={14} className="text-coral" />
            添加文字 / 空白便签
          </button>
          {entries.length ? (
            <button
              type="button"
              onClick={() => {
                setEntries([])
                showToast({ message: '画布已清空，收藏卡片仍保留在卡池', kind: 'info' })
              }}
              className="inline-flex items-center gap-1.5 rounded-full border border-ink/10 bg-white px-3.5 py-2 text-xs font-bold text-ink-soft shadow-pill hover:text-ink"
            >
              <RotateCcw size={13} />
              清空画布
            </button>
          ) : null}
          <button
            type="button"
            data-preview-export=""
            disabled={exporting || visibleEntries.length === 0}
            onClick={() => void createPreview()}
            className="inline-flex items-center gap-1.5 rounded-full bg-coral px-4 py-2 text-xs font-bold text-white shadow-pill transition-colors hover:bg-[#d76f54] disabled:cursor-not-allowed disabled:opacity-45"
          >
            {exporting ? <LoaderCircle size={14} className="animate-spin" /> : <ImageDown size={14} />}
            {exporting ? '正在生成预览…' : '预览并导出长图'}
          </button>
        </div>

        <div ref={frameRef} className="relative mx-auto w-full max-w-[680px] overflow-hidden rounded-[24px] shadow-[0_20px_44px_-26px_rgba(61,64,91,0.5)]" style={{ height: canvasHeight * scale }}>
          <div
            ref={exportRef}
            data-editor-export=""
            className="absolute left-0 top-0 origin-top-left bg-[#F7EFE6] px-7 py-7 text-left"
            style={{ width: EXPORT_WIDTH, minHeight: 360, transform: `scale(${scale})` }}
          >
            <div className="pointer-events-none absolute inset-0 opacity-45 [background-image:radial-gradient(rgba(61,64,91,0.09)_0.7px,transparent_0.7px)] [background-size:12px_12px]" />
            <header className="relative border-b-2 border-ink/70 pb-4 text-center">
              <span className="font-display text-[10px] font-bold uppercase tracking-[0.32em] text-coral">My Word Journal</span>
              <h2 className="mt-1 font-display text-[34px] font-bold text-ink">Little Words, Big Days</h2>
              <p className="mt-1 text-[11px] font-bold text-ink-soft">精选 {cardCount} 张单词卡片 · {textCount} 段手账文字</p>
            </header>

            <div className="relative mt-6 space-y-6" data-editor-entries="">
              {visibleEntries.length === 0 ? (
                <div className="flex min-h-[220px] flex-col items-center justify-center rounded-[20px] border-2 border-dashed border-ink/15 bg-white/35 px-8 text-center">
                  <span className="font-display text-2xl font-bold text-ink/65">Your page is waiting.</span>
                  <span className="mt-2 text-xs font-semibold leading-relaxed text-ink-soft">先在上方卡池勾选卡片，再点「放入预览画布」；也可以添加空白便签。</span>
                </div>
              ) : null}
              {visibleEntries.map(({ entry, item }, index) => (
                <article
                  key={entry.key}
                  data-editor-entry={entry.key}
                  data-entry-word={item?.word}
                  draggable={!exporting}
                  onDragStart={(event) => {
                    setDragKey(entry.key)
                    event.dataTransfer.effectAllowed = 'move'
                    event.dataTransfer.setData('text/plain', entry.key)
                  }}
                  onDragEnd={() => setDragKey(null)}
                  onDragOver={(event) => event.preventDefault()}
                  onDrop={(event) => dropEntry(event, entry.key)}
                  className={cn('relative', dragKey === entry.key && 'opacity-45')}
                >
                  {entry.kind === 'card' && item ? (
                    <CanvasCard
                      key={`${entry.key}-${item.updated_at}`}
                      item={item}
                      first={index === 0}
                      last={index === visibleEntries.length - 1}
                      exporting={exporting}
                      onMove={(direction) => moveEntry(entry.key, direction)}
                      onRemove={() => removeEntry(entry.key)}
                      onOpen={onOpenWord}
                    />
                  ) : entry.kind === 'text' ? (
                    <div className="relative rounded-[16px] border border-ink/10 bg-[#FFF7DE] px-5 pb-4 pt-5 shadow-[0_10px_24px_-18px_rgba(61,64,91,0.5)]">
                      <span className="tape absolute -top-2 left-1/2 h-5 w-20 -translate-x-1/2 -rotate-2 rounded-[3px] opacity-85" />
                      <EntryControls
                        label="文字便签"
                        first={index === 0}
                        last={index === visibleEntries.length - 1}
                        exporting={exporting}
                        onMove={(direction) => moveEntry(entry.key, direction)}
                        onRemove={() => removeEntry(entry.key)}
                      />
                      <span className="mb-2 block text-[9px] font-black tracking-[0.2em] text-ink/45">NOTE · 手写便签</span>
                      {exporting ? (
                        <div className="min-h-12 whitespace-pre-wrap font-display text-[16px] italic leading-[1.75] text-ink/85">{entry.text}</div>
                      ) : (
                        <textarea
                          value={entry.text}
                          maxLength={1000}
                          rows={3}
                          aria-label="独立文字块内容"
                          placeholder="在这里写字，或留作空白手写便签区……"
                          onChange={(event) => setEntries((current) => current.map((candidate) => candidate.key === entry.key && candidate.kind === 'text' ? { ...candidate, text: event.target.value } : candidate))}
                          className="w-full resize-y bg-transparent font-display text-[16px] italic leading-[1.75] text-ink/85 outline-none placeholder:text-ink-soft/45"
                        />
                      )}
                    </div>
                  ) : null}
                </article>
              ))}
            </div>
            <footer className="relative mt-7 flex items-center justify-between border-t border-ink/15 pt-3 text-[9px] font-bold uppercase tracking-[0.18em] text-ink-soft">
              <span>WordJournal · 单词手账</span>
              <span>{todayLabel}</span>
            </footer>
          </div>
        </div>
      </section>

      {preview
        ? createPortal(
            <div className="fixed inset-0 z-[110] flex items-center justify-center bg-ink/45 p-4 backdrop-blur-sm" role="dialog" aria-modal="true" aria-label="导出手账预览">
              <div className="flex max-h-[94vh] w-full max-w-[820px] flex-col overflow-hidden rounded-[24px] border border-white/70 bg-[#FFFDF9] shadow-2xl">
                <div className="flex shrink-0 items-center justify-between gap-3 border-b border-ink/10 px-5 py-3">
                  <div>
                    <h3 className="text-base font-extrabold text-ink">导出预览 · 只包含当前画布</h3>
                    <p className="mt-0.5 text-[11px] font-semibold text-ink-soft">{preview.width} × {preview.height} PNG · {cardCount} 张卡片 · {textCount} 个文字块</p>
                  </div>
                  <button type="button" aria-label="关闭导出预览" onClick={() => setPreview(null)} className="flex h-9 w-9 items-center justify-center rounded-full bg-paper-2 text-ink-soft hover:text-ink">
                    <X size={17} />
                  </button>
                </div>
                <div className="nice-scroll min-h-0 flex-1 overflow-auto bg-paper-2/70 p-4 text-center">
                  <img src={preview.url} alt="仅含当前画布选中卡片和文字的手账长图预览" className="mx-auto h-auto w-full max-w-[680px] rounded-[16px] bg-white shadow-sticker" />
                </div>
                <div className="flex shrink-0 flex-wrap items-center justify-end gap-2 border-t border-ink/10 px-5 py-3">
                  <button type="button" onClick={() => setPreview(null)} className="rounded-full border border-ink/10 bg-white px-4 py-2 text-xs font-bold text-ink hover:bg-paper-2">返回继续编辑</button>
                  <button type="button" onClick={printPreview} className="inline-flex items-center gap-1.5 rounded-full border border-ink/10 bg-white px-4 py-2 text-xs font-bold text-ink shadow-pill hover:bg-butter/30">
                    <Printer size={14} className="text-coral" />
                    打印长图
                  </button>
                  <button type="button" data-download-export="" onClick={downloadPreview} className="inline-flex items-center gap-1.5 rounded-full bg-coral px-5 py-2 text-xs font-bold text-white shadow-pill hover:bg-[#d76f54]">
                    <Download size={14} />
                    下载 PNG 长图
                  </button>
                </div>
              </div>
            </div>,
            document.body,
          )
        : null}
    </div>
  )
}
