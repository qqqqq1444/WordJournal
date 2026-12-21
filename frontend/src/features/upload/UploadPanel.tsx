import { motion, useReducedMotion } from 'framer-motion'
import {
  Camera,
  Check,
  ImagePlus,
  Info,
  LoaderCircle,
  RefreshCw,
  ScanLine,
  Sparkles,
  TriangleAlert,
  Zap,
} from 'lucide-react'
import { useRef, useState, type ChangeEvent, type DragEvent } from 'react'
import { DoodleCamera, DoodleError } from '../../components/Doodles'
import { Button } from '../../components/ui/Button'
import type { DemoItem } from '../../lib/types'
import { cn, formatBytes } from '../../lib/utils'
import { useAppStore } from '../../store/useAppStore'

interface UploadPanelProps {
  demos: DemoItem[]
  onFile: (file: File) => void
  onDemo: (demo: DemoItem) => void
  onReset: () => void
}

function DemoRow({
  demos,
  onDemo,
  busy,
  compact = false,
}: {
  demos: DemoItem[]
  onDemo: (demo: DemoItem) => void
  busy: boolean
  compact?: boolean
}) {
  if (!demos.length) return null
  return (
    <div className={cn('mt-4', compact && 'mt-3')}>
      <div className="mb-2 flex items-center gap-1.5 px-1 text-[11px] font-bold tracking-wide text-ink-soft">
        <Sparkles size={13} className="text-butter" />
        {compact ? '切换示例场景' : '没有照片？试试示例场景'}
      </div>
      <div className="grid grid-cols-3 gap-2">
        {demos.map((d) => (
          <motion.button
            key={d.name}
            type="button"
            disabled={busy}
            whileHover={{ y: -2 }}
            whileTap={{ scale: 0.96 }}
            onClick={() => onDemo(d)}
            title={d.subtitle}
            className="group flex flex-col items-center gap-1.5 rounded-2xl border border-ink/8 bg-white/70 p-1.5 text-center shadow-pill transition-colors hover:border-coral/40 hover:bg-butter/20 disabled:cursor-not-allowed disabled:opacity-55"
          >
            <img
              src={d.image_url}
              alt={d.title}
              loading="lazy"
              decoding="async"
              className="h-12 w-full rounded-xl object-cover"
            />
            <span className="truncate text-[11px] font-bold text-ink">{d.title}</span>
          </motion.button>
        ))}
      </div>
    </div>
  )
}

function ErrorNote({ message }: { message: string }) {
  return (
    <div className="mt-3 flex items-start gap-2.5 rounded-2xl border border-coral/25 bg-coral/[0.07] px-3.5 py-3 text-left">
      <TriangleAlert size={17} className="mt-0.5 shrink-0 text-coral" />
      <div className="min-w-0 text-xs leading-relaxed">
        <p className="font-bold text-ink">识别走神了</p>
        <p className="text-ink-soft">{message}</p>
      </div>
    </div>
  )
}

export function UploadPanel({ demos, onFile, onDemo, onReset }: UploadPanelProps) {
  const reduce = useReducedMotion()
  const status = useAppStore((s) => s.status)
  const error = useAppStore((s) => s.error)
  const image = useAppStore((s) => s.image)
  const result = useAppStore((s) => s.result)
  const hoveredWord = useAppStore((s) => s.hoveredWord)
  const [dragging, setDragging] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)
  const cameraRef = useRef<HTMLInputElement>(null)

  const busy = status === 'compressing' || status === 'scanning'
  const scanning = status === 'scanning'
  const compressing = status === 'compressing'
  const ratio = image ? image.width / image.height : 4 / 3
  const hovered = result?.words.find((w) => w.word === hoveredWord) ?? null

  const pickFile = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (file) onFile(file)
  }

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault()
    setDragging(false)
    const file = e.dataTransfer.files?.[0]
    if (file) onFile(file)
  }

  const savedPct =
    image && image.originalSize > image.size
      ? Math.max(1, Math.round((1 - image.size / image.originalSize) * 100))
      : 0

  return (
    <section className="paper-card relative flex flex-col rounded-[30px] p-4 sm:p-5">
      <span className="tape absolute -top-2.5 left-8 h-5 w-20 -rotate-3 rounded-[3px] opacity-90" />

      <div className="mb-3 flex items-center justify-between gap-2 px-1">
        <div className="flex items-center gap-2.5">
          <span className="flex h-8 w-8 items-center justify-center rounded-full bg-butter/75 font-display text-sm font-extrabold text-ink">
            01
          </span>
          <div>
            <h2 className="text-[17px] font-extrabold leading-tight tracking-wide text-ink">放入一张照片</h2>
            <p className="text-[11px] font-semibold text-ink-soft">生活里的任意一角，都能变成单词贴纸</p>
          </div>
        </div>
        {image ? (
          <button
            type="button"
            onClick={onReset}
            className="inline-flex items-center gap-1 rounded-full px-2.5 py-1.5 text-xs font-bold text-ink-soft transition-colors hover:bg-ink/5 hover:text-ink"
          >
            <RefreshCw size={13} />
            清空
          </button>
        ) : null}
      </div>

      <input
        ref={inputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/*"
        className="hidden"
        onChange={pickFile}
      />
      <input
        ref={cameraRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={pickFile}
      />

      {!image ? (
        <>
          <div
            onDragOver={(e) => {
              e.preventDefault()
              setDragging(true)
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={handleDrop}
            className={cn(
              'relative flex flex-col items-center rounded-[24px] border-2 border-dashed px-4 py-5 text-center transition-colors duration-200',
              dragging
                ? 'border-coral bg-coral/[0.06]'
                : 'border-ink/15 bg-paper-2/55 hover:border-coral/55 hover:bg-butter/15',
            )}
          >
            {compressing || scanning ? (
              <div className="flex flex-col items-center py-4">
                <div className="relative flex h-20 w-20 items-center justify-center rounded-[24px] border border-white bg-butter/50 shadow-pill">
                  <LoaderCircle size={30} className="animate-spin text-ink" />
                </div>
                <p className="mt-4 text-base font-extrabold text-ink">
                  {compressing ? '正在压缩图片…' : '正在识别画面里的单词…'}
                </p>
                <p className="mt-1 text-xs text-ink-soft">
                  {compressing ? '长边压到 1280px，上传更快' : '马上就好，贴纸正在路上'}
                </p>
              </div>
            ) : (
              <>
                <DoodleCamera className="w-36 sm:w-40" />
                <p className="mt-1 text-base font-extrabold tracking-wide text-ink">把照片拖到这里</p>
                <p className="mt-1 text-xs font-semibold text-ink-soft">或点击选择本地图片 · JPG / PNG / WebP</p>
                <div className="mt-4 flex flex-wrap justify-center gap-2.5">
                  <Button icon={<ImagePlus size={17} />} onClick={() => inputRef.current?.click()}>
                    选择图片
                  </Button>
                  <Button variant="secondary" icon={<Camera size={17} />} onClick={() => cameraRef.current?.click()}>
                    拍一张
                  </Button>
                </div>
                <p className="mt-3.5 inline-flex items-center gap-1.5 rounded-full bg-white/70 px-3 py-1 text-[11px] font-semibold text-ink-soft">
                  <Zap size={12} className="text-coral" />
                  上传前自动压缩到长边 1280px
                </p>
              </>
            )}
          </div>
          {status === 'error' && error ? <ErrorNote message={error} /> : null}
          <DemoRow demos={demos} onDemo={onDemo} busy={busy} />
        </>
      ) : (
        <>
          <div className="relative flex justify-center">
            <div className="relative" style={{ width: `min(100%, ${Math.round(420 * ratio)}px)` }}>
              <div
                className="relative w-full overflow-hidden rounded-[24px] bg-paper-2 shadow-[0_10px_30px_-14px_rgba(61,64,91,0.35)]"
                style={{ aspectRatio: `${image.width} / ${image.height}` }}
              >
                <img
                  src={image.url}
                  alt="待识别的原图"
                  className="absolute inset-0 h-full w-full object-cover"
                  draggable={false}
                />
                {/* 四角描边 */}
                <span className="pointer-events-none absolute left-2 top-2 h-4 w-4 rounded-tl-md border-l-2 border-t-2 border-white/90" />
                <span className="pointer-events-none absolute right-2 top-2 h-4 w-4 rounded-tr-md border-r-2 border-t-2 border-white/90" />
                <span className="pointer-events-none absolute bottom-2 left-2 h-4 w-4 rounded-bl-md border-b-2 border-l-2 border-white/90" />
                <span className="pointer-events-none absolute bottom-2 right-2 h-4 w-4 rounded-br-md border-b-2 border-r-2 border-white/90" />

                {scanning ? (
                  <div className="absolute inset-0 bg-ink/25">
                    <motion.div
                      className="pointer-events-none absolute inset-x-0 top-0 h-full"
                      style={{
                        background:
                          'linear-gradient(to bottom, transparent 45%, rgba(242,204,143,0.20) 48%, rgba(255,255,255,0.85) 50%, rgba(224,122,95,0.55) 52%, transparent 55%)',
                      }}
                      initial={{ y: '-100%' }}
                      animate={reduce ? { y: '0%' } : { y: ['-100%', '100%'] }}
                      transition={reduce ? undefined : { duration: 1.75, repeat: Infinity, ease: 'linear' }}
                    />
                    <span className="absolute left-1/2 top-1/2 flex -translate-x-1/2 -translate-y-1/2 items-center gap-2 whitespace-nowrap rounded-full bg-ink/80 px-4 py-2 text-xs font-bold text-paper shadow-float backdrop-blur-sm">
                      <ScanLine size={15} className="shrink-0 text-butter" />
                      正在识别画面里的单词…
                    </span>
                  </div>
                ) : null}
              </div>

              {hovered && !scanning && !result?.predictions?.length ? (
                <motion.div
                  key={hovered.word}
                  initial={{ opacity: 0, scale: 0.96 }}
                  animate={{ opacity: 1, scale: 1 }}
                  transition={{ duration: 0.16 }}
                  className="pointer-events-none absolute rounded-xl border-2 border-coral bg-coral/15 shadow-[0_0_0_3px_rgba(255,255,255,0.35)]"
                  style={{
                    left: `${hovered.bbox[0] * 100}%`,
                    top: `${hovered.bbox[1] * 100}%`,
                    width: `${hovered.bbox[2] * 100}%`,
                    height: `${hovered.bbox[3] * 100}%`,
                  }}
                >
                  <span
                    className={cn(
                      'absolute left-0 whitespace-nowrap rounded-full bg-coral px-2 py-0.5 text-[11px] font-bold text-white shadow-pill',
                      hovered.bbox[1] < 0.09 ? 'top-full mt-1.5' : '-top-7',
                    )}
                  >
                    {hovered.word}
                  </span>
                </motion.div>
              ) : null}
            </div>
          </div>

          <div className="mt-3.5 rounded-2xl border border-ink/8 bg-paper-2/60 px-3.5 py-3">
            <div className="flex items-center justify-between gap-2">
              <span className="truncate text-xs font-bold text-ink">{image.name}</span>
              <span className="shrink-0 text-[11px] font-semibold text-ink-soft">
                {image.width} × {image.height}
              </span>
            </div>
            <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[11px] font-semibold text-ink-soft">
              <span>{formatBytes(image.originalSize)}</span>
              <span>→</span>
              <span className="font-bold text-ink">{formatBytes(image.size)}</span>
              {savedPct > 0 ? (
                <span className="inline-flex items-center gap-0.5 rounded-full bg-sage/20 px-2 py-0.5 font-bold text-ink">
                  <Check size={11} className="text-sage" />
                  已压缩 {savedPct}%
                </span>
              ) : null}
              {result ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-white/80 px-2 py-0.5 font-bold text-ink-soft">
                  <Zap size={11} className="text-butter" />
                  {result.elapsed_ms} ms
                </span>
              ) : null}
            </div>

            {result ? (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {result.cached ? (
                  <span className="rounded-full bg-sage/20 px-2 py-0.5 text-[11px] font-bold text-ink">缓存命中 · 秒出</span>
                ) : null}
                {result.demo ? (
                  <span className="rounded-full bg-butter/55 px-2 py-0.5 text-[11px] font-bold text-ink">示例场景</span>
                ) : null}
                {result.provider === 'mock' || result.fallback ? (
                  <span className="rounded-full bg-paper-2 px-2 py-0.5 text-[11px] font-bold text-ink-soft">
                    {result.fallback ? '识别服务暂不可用' : '演示数据'}
                  </span>
                ) : (
                  <span className="rounded-full bg-sage/20 px-2 py-0.5 text-[11px] font-bold text-ink">
                    {result.provider.includes('local') ? '本地识别' : 'AI 识别'}
                  </span>
                )}
              </div>
            ) : null}
          </div>

          {status === 'error' && error ? (
            <div className="mt-3 flex items-start gap-3 rounded-2xl border border-coral/25 bg-coral/[0.07] px-3.5 py-3">
              <DoodleError className="hidden w-16 shrink-0 sm:block" />
              <div className="min-w-0 flex-1">
                <p className="text-xs font-bold text-ink">这张图没有识别成功</p>
                <p className="mt-0.5 text-xs leading-relaxed text-ink-soft">{error}</p>
                <div className="mt-2.5 flex flex-wrap gap-2">
                  <Button size="sm" icon={<RefreshCw size={14} />} onClick={() => inputRef.current?.click()}>
                    换一张
                  </Button>
                  <Button size="sm" variant="secondary" icon={<Info size={14} />} onClick={() => inputRef.current?.click()}>
                    选择其他图片
                  </Button>
                </div>
              </div>
            </div>
          ) : null}

          <div className="mt-3 flex gap-2">
            <Button
              size="sm"
              variant="secondary"
              icon={<ImagePlus size={15} />}
              onClick={() => inputRef.current?.click()}
              disabled={busy}
              className="flex-1"
            >
              {scanning || compressing ? '识别中…' : '换一张图片'}
            </Button>
            <Button
              size="sm"
              variant="soft"
              icon={<Camera size={15} />}
              onClick={() => cameraRef.current?.click()}
              disabled={busy}
              className="flex-1"
            >
              重新拍
            </Button>
          </div>

          <DemoRow demos={demos} onDemo={onDemo} busy={busy} compact />
        </>
      )}

      <p className="mt-4 flex items-start gap-1.5 px-1 text-[11px] leading-relaxed text-ink-soft">
        <Info size={13} className="mt-0.5 shrink-0" />
        图片只保存在本机 backend/data，识别与压缩全部在本地完成，不会上传到外网。
      </p>
    </section>
  )
}
