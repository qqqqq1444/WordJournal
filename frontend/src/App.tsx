import { useQuery, useQueryClient } from '@tanstack/react-query'
import { BookHeart, ChartColumn, ImagePlus, RefreshCw, Sparkles, WifiOff } from 'lucide-react'
import { useCallback, useEffect, useRef, type ChangeEvent } from 'react'
import { Header } from './components/Header'
import { ContextMenu } from './components/ui/ContextMenu'
import { Toast } from './components/ui/Toast'
import { JournalDrawer } from './features/journal/JournalDrawer'
import { StickerBoard } from './features/recognize/StickerBoard'
import { UploadPanel } from './features/upload/UploadPanel'
import { WordCard } from './features/word/WordCard'
import { api } from './lib/api'
import { useSavedWords } from './lib/hooks'
import { compressImage, fetchDemoFile } from './lib/image'
import { stopSpeaking } from './lib/tts'
import type { DemoItem } from './lib/types'
import { cn } from './lib/utils'
import { useAppStore } from './store/useAppStore'

function ServerBanner({ onRetry }: { onRetry: () => void }) {
  return (
    <div className="mx-auto w-full max-w-[1500px] px-4 pb-3 sm:px-6 lg:px-8">
      <div className="flex flex-col gap-2 rounded-2xl border border-coral/25 bg-coral/[0.07] px-4 py-3 text-xs sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-2.5">
          <WifiOff size={17} className="mt-0.5 shrink-0 text-coral" />
          <div className="leading-relaxed">
            <p className="font-bold text-ink">后端服务还没连上（127.0.0.1:8010）</p>
            <p className="text-ink-soft">
              请在 WordJournal 目录运行 <code className="rounded bg-white/80 px-1.5 py-0.5 font-mono text-[11px]">run.bat</code>{' '}
              或 <code className="rounded bg-white/80 px-1.5 py-0.5 font-mono text-[11px]">dev.bat</code>，再点右侧重试。
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onRetry}
          className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-full bg-white px-4 py-2 text-xs font-bold text-ink shadow-pill transition-colors hover:bg-paper-2"
        >
          <RefreshCw size={14} />
          重试连接
        </button>
      </div>
    </div>
  )
}

function MobileNav({ savedCount }: { savedCount: number }) {
  const drawerOpen = useAppStore((s) => s.drawerOpen)
  const drawerTab = useAppStore((s) => s.drawerTab)
  const openDrawer = useAppStore((s) => s.openDrawer)
  const closeDrawer = useAppStore((s) => s.closeDrawer)

  const itemClass = (active: boolean) =>
    cn(
      'flex flex-1 flex-col items-center justify-center gap-1 rounded-2xl py-1.5 text-[11px] font-bold transition-colors',
      active ? 'text-coral' : 'text-ink-soft',
    )

  return (
    <nav
      className="fixed inset-x-0 bottom-0 z-30 flex h-[68px] items-stretch gap-1 border-t border-ink/10 bg-white/95 px-3 pt-1.5 pb-[env(safe-area-inset-bottom)] shadow-[0_-12px_30px_-20px_rgba(61,64,91,0.4)] backdrop-blur-sm lg:hidden"
      aria-label="底部导航"
    >
      <button
        type="button"
        className={itemClass(!drawerOpen)}
        onClick={() => {
          closeDrawer()
          window.scrollTo({ top: 0, behavior: 'smooth' })
        }}
      >
        <Sparkles size={19} />
        识别
      </button>
      <button
        type="button"
        className={itemClass(drawerOpen && drawerTab === 'journal')}
        onClick={() => (drawerOpen && drawerTab === 'journal' ? closeDrawer() : openDrawer('journal'))}
      >
        <span className="relative">
          <BookHeart size={19} />
          {savedCount > 0 ? (
            <span className="absolute -right-3 -top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-coral px-1 text-[9px] font-extrabold leading-none text-white">
              {savedCount > 99 ? '99+' : savedCount}
            </span>
          ) : null}
        </span>
        手账
      </button>
      <button
        type="button"
        className={itemClass(drawerOpen && drawerTab === 'stats')}
        onClick={() => (drawerOpen && drawerTab === 'stats' ? closeDrawer() : openDrawer('stats'))}
      >
        <ChartColumn size={19} />
        统计
      </button>
    </nav>
  )
}

export default function App() {
  const qc = useQueryClient()
  const beginUpload = useAppStore((s) => s.beginUpload)
  const reqSeq = useRef(0)
  const abortRef = useRef<AbortController | null>(null)
  const fabInputRef = useRef<HTMLInputElement>(null)

  const healthQuery = useQuery({ queryKey: ['health'], queryFn: api.health, staleTime: 30000, retry: 1 })
  const demosQuery = useQuery({ queryKey: ['demos'], queryFn: api.demos, staleTime: Infinity })
  const statsQuery = useQuery({ queryKey: ['stats'], queryFn: api.stats, staleTime: 4000 })
  const savedWords = useSavedWords()

  const runRecognition = useCallback(
    async (file: File) => {
      const seq = ++reqSeq.current
      abortRef.current?.abort()
      const prevUrl = useAppStore.getState().image?.url
      if (prevUrl) URL.revokeObjectURL(prevUrl)
      stopSpeaking()
      beginUpload()

      try {
        const comp = await compressImage(file)
        if (seq !== reqSeq.current) return
        const url = URL.createObjectURL(comp.blob)
        const store = useAppStore.getState()
        store.setImage({
          url,
          name: comp.name,
          width: comp.width,
          height: comp.height,
          size: comp.size,
          originalSize: comp.originalSize,
          type: comp.type,
        })
        store.setScanning()

        const ctrl = new AbortController()
        abortRef.current = ctrl
        let timedOut = false
        const timer = window.setTimeout(() => {
          timedOut = true
          ctrl.abort()
        }, 15000)

        try {
          const res = await api.recognize(comp.blob, comp.name, ctrl.signal)
          if (seq !== reqSeq.current) return
          useAppStore.getState().setResult(res)
          qc.invalidateQueries({ queryKey: ['stats'] })
          if (window.innerWidth < 1024) {
            window.setTimeout(() => {
              document.getElementById('sticker-board')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
            }, 160)
          }
          if (res.cached) {
            useAppStore.getState().showToast({
              message: `缓存命中 · ${res.elapsed_ms}ms 秒出结果`,
              kind: 'success',
            })
          }
        } catch (err) {
          if (seq !== reqSeq.current) return
          const e = err as Error
          if (e?.name === 'AbortError' || timedOut) {
            useAppStore.getState().setError('识别超时了，请确认后端已启动后重试')
          } else {
            useAppStore.getState().setError(e?.message || '识别失败，请稍后重试')
          }
        } finally {
          window.clearTimeout(timer)
        }
      } catch (err) {
        if (seq !== reqSeq.current) return
        useAppStore.getState().setError((err as Error)?.message || '图片压缩失败，请换一张')
      }
    },
    [beginUpload, qc],
  )

  const handleDemo = useCallback(
    async (demo: DemoItem) => {
      try {
        const file = await fetchDemoFile(demo.image_url, demo.name)
        await runRecognition(file)
      } catch (err) {
        useAppStore.getState().showToast({ message: (err as Error)?.message || '示例图片加载失败', kind: 'error' })
      }
    },
    [runRecognition],
  )

  const handleReset = useCallback(() => {
    reqSeq.current += 1
    abortRef.current?.abort()
    const prevUrl = useAppStore.getState().image?.url
    if (prevUrl) URL.revokeObjectURL(prevUrl)
    stopSpeaking()
    useAppStore.getState().resetAll()
  }, [])

  const handleFabFile = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (file) void runRecognition(file)
  }

  useEffect(() => {
    return () => {
      reqSeq.current += 1
      abortRef.current?.abort()
      const url = useAppStore.getState().image?.url
      if (url) URL.revokeObjectURL(url)
    }
  }, [])

  return (
    <div className="app-bg min-h-screen pb-24 lg:pb-[96px]">
      <Header health={healthQuery.data} healthError={healthQuery.isError} stats={statsQuery.data} />

      {healthQuery.isError ? <ServerBanner onRetry={() => healthQuery.refetch()} /> : null}

      <main className="mx-auto grid w-full max-w-[1500px] gap-5 px-4 pb-6 pt-1 sm:px-6 lg:grid-cols-[minmax(340px,390px)_1fr] lg:gap-6 lg:px-8">
        <UploadPanel
          demos={demosQuery.data ?? []}
          onFile={runRecognition}
          onDemo={handleDemo}
          onReset={handleReset}
        />
        <StickerBoard savedWords={savedWords} />
      </main>

      {/* 移动端悬浮上传按钮 */}
      <input ref={fabInputRef} type="file" accept="image/*" className="hidden" onChange={handleFabFile} />
      <button
        type="button"
        aria-label="上传新照片"
        onClick={() => fabInputRef.current?.click()}
        className="fixed bottom-[84px] right-4 z-20 flex h-13 w-13 items-center justify-center rounded-full border-2 border-white bg-coral text-white shadow-float transition-transform active:scale-95 lg:hidden"
      >
        <ImagePlus size={22} />
      </button>

      <JournalDrawer />
      <WordCard />
      <ContextMenu />
      <Toast />
      <MobileNav savedCount={statsQuery.data?.saved_total ?? 0} />
    </div>
  )
}
