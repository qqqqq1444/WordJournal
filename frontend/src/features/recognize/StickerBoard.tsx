import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { BookHeart, Crown, LoaderCircle, MousePointerClick, ScanLine, Sparkles, TriangleAlert } from 'lucide-react'
import { DoodleEmpty, DoodleError } from '../../components/Doodles'
import { Sticker } from '../../components/ui/Sticker'
import { categoryMeta, cn, defaultStickerColor } from '../../lib/utils'
import { useAppStore } from '../../store/useAppStore'
import type { Prediction, WordItem } from '../../lib/types'

function SkeletonCard({ index }: { index: number }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: index * 0.08, duration: 0.3 }}
      className="relative rounded-[26px] border border-white bg-white p-[7px] shadow-sticker"
    >
      <span className="tape absolute -top-2.5 left-1/2 h-5 w-16 -translate-x-1/2 -rotate-3 rounded-[3px] opacity-80" />
      <div className="shimmer h-[178px] rounded-[19px] p-4">
        <div className="flex items-center gap-2.5">
          <div className="h-11 w-11 rounded-2xl bg-white/70" />
          <div className="flex-1 space-y-2">
            <div className="h-5 w-3/4 rounded-full bg-white/75" />
            <div className="h-2.5 w-1/2 rounded-full bg-white/60" />
          </div>
        </div>
        <div className="mt-5 h-4 w-2/3 rounded-full bg-white/70" />
        <div className="mt-auto pt-8">
          <div className="h-4 w-24 rounded-full bg-white/55" />
        </div>
      </div>
    </motion.div>
  )
}

function GhostSticker({ word, rotate, className }: { word: string; rotate: number; className?: string }) {
  return (
    <div
      style={{ rotate: `${rotate}deg` }}
      className={`flex h-[104px] w-[114px] flex-col items-center justify-center rounded-[22px] border-2 border-dashed border-ink/15 bg-white/55 text-ink/30 ${className ?? ''}`}
    >
      <span className="font-display text-[20px] font-bold leading-none">{word}</span>
      <span className="mt-1.5 text-[10px] font-bold tracking-widest">贴纸</span>
    </div>
  )
}

/** 前端只展示置信度 > 1% 的候选（与后端默认阈值一致，双保险过滤），最多 5 个。 */
const MIN_CONFIDENCE = 0.01
const MAX_PREDICTIONS = 5

/** 把分类候选转为可收藏/发音的 WordItem，用于点击打开词卡；Top-1 复用后端词表元数据。 */
function predictionToWordItem(
  prediction: Prediction,
  all: Prediction[],
  cropUrl?: string,
  topWord?: WordItem,
): WordItem {
  const image = cropUrl || prediction.crop_url || topWord?.crop_url
  if (topWord && topWord.word === prediction.label) {
    return {
      ...topWord,
      meaning: prediction.cn || topWord.meaning,
      confidence: prediction.confidence,
      predictions: all,
      crop_url: image,
    }
  }
  return {
    word: prediction.label,
    ipa: '',
    meaning: prediction.cn || prediction.label,
    pos: '',
    example: '',
    category: 'object',
    confidence: prediction.confidence,
    bbox: [0, 0, 1, 1],
    crop_url: image,
    predictions: all,
  }
}

function ConfidenceBar({ confidence, className }: { confidence: number; className?: string }) {
  const pct = Math.round(clamp01(confidence) * 100)
  return (
    <div className={cn('w-full h-1.5 rounded-full bg-white/40 overflow-hidden', className)}>
      <div className="h-full bg-butter" style={{ width: `${pct}%` }} />
    </div>
  )
}

function clamp01(v: number) {
  return Math.min(1, Math.max(0, v))
}

/** 图像分类面板：主体贴纸预览 + 只列出置信度 > 1% 的最多 5 个候选与中文释义；低置信度显示「无法确定」。 */
function ClassifyPanel({
  predictions,
  uncertain,
  topWord,
  stickerUrl,
  onOpen,
}: {
  predictions: Prediction[]
  uncertain: boolean
  topWord?: WordItem
  stickerUrl?: string
  onOpen: (word: WordItem) => void
}) {
  const reduce = useReducedMotion()
  // 后端已按当前阈值过滤并只返回最多 5 个；这里再做一次双保险过滤
  const shown = predictions.filter((p) => p.confidence > MIN_CONFIDENCE).slice(0, MAX_PREDICTIONS)
  const top = shown[0]
  const reference = topWord
  return (
    <motion.div
      key="classify-panel"
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0 }}
      className="flex flex-1 flex-col"
    >
      {uncertain ? (
        <div className="flex flex-1 flex-col items-center justify-center py-6 text-center">
          <DoodleEmpty className="w-44 sm:w-48 -rotate-3" />
          <h3 className="mt-2 text-lg font-extrabold tracking-wide text-ink">无法确定</h3>
          <p className="mt-1.5 max-w-xs text-sm leading-relaxed text-ink-soft">
            置信度太低（最可能的类别也没超过 1%），模型不敢断言画面里是什么。换一张主体更清晰、主体更大的照片再试。
          </p>
          {reference ? (
            <div className="mt-5 w-full max-w-xs rounded-2xl border border-ink/8 bg-white/80 p-4 text-left">
              <p className="mb-2 text-[11px] font-bold text-ink-soft">最可能的类别（供参考，未达阈值）</p>
              <div className="flex items-center gap-3">
                <span className="flex shrink-0 h-10 w-10 items-center justify-center rounded-xl border border-white bg-white/70 shadow-sm">
                  <Crown size={16} className="text-butter" />
                </span>
                <div className="min-w-0">
                  <div className="truncate font-display font-bold text-ink">{reference.word}</div>
                  {reference.meaning ? (
                    <div className="mt-0.5 text-[14px] text-ink/75">{reference.meaning}</div>
                  ) : null}
                </div>
              </div>
              <ConfidenceBar confidence={reference.confidence} className="mt-2" />
              <p className="mt-1 text-[11px] font-semibold text-ink-soft">
                置信度 {formatPct(reference.confidence)}（未超过 1% 阈值）
              </p>
            </div>
          ) : null}
          <p className="mt-4 text-[11px] font-semibold text-ink-soft">
            本地 CLIP ViT-B/32 零样本 · 400 常用词
          </p>
        </div>
      ) : (
        <div className="flex flex-1 flex-col">
          {stickerUrl ? (
            <div className="mb-4 flex justify-center">
              <motion.div
                initial={reduce ? { opacity: 0 } : { opacity: 0, y: 12, scale: 0.92 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                transition={{ type: 'spring', stiffness: 260, damping: 22 }}
                className="relative flex h-[176px] w-full max-w-[320px] items-center justify-center"
              >
                <span className="absolute inset-x-10 bottom-5 h-6 rounded-full bg-ink/10 blur-xl" aria-hidden />
                <img
                  src={stickerUrl}
                  alt="识别主体贴纸"
                  draggable={false}
                  decoding="async"
                  className="relative max-h-[168px] max-w-full -rotate-2 object-contain drop-shadow-[0_12px_14px_rgba(61,64,91,0.24)]"
                />
              </motion.div>
            </div>
          ) : null}

          <div className="mb-3 flex flex-wrap items-end justify-between gap-x-2 gap-y-1 px-1">
            <h3 className="text-[19px] font-extrabold leading-tight tracking-wide text-ink">
              图片里是什么{' '}
              <span className="text-[13px] font-bold text-ink-soft">(候选词 · 置信度 &gt; 1%)</span>
            </h3>
            <p className="text-[11px] font-semibold text-ink-soft">
              最高置信度 {formatPct(top?.confidence ?? 0)} · 本地 CLIP ViT-B/32 · 400 常用词
            </p>
          </div>
          <div className="grid grid-cols-1 gap-3 px-1">
            {shown.map((prediction, i) => {
              const isTop = i === 0
              return (
                <motion.button
                  key={prediction.id ?? prediction.label}
                  type="button"
                  onClick={() =>
                    onOpen(
                      predictionToWordItem(
                        prediction,
                        shown,
                        prediction.crop_url || stickerUrl,
                        topWord,
                      ),
                    )
                  }
                  whileHover={reduce ? undefined : { scale: 1.02 }}
                  whileTap={{ scale: 0.98 }}
                  className={cn(
                    'flex items-center gap-3 rounded-xl border px-3 py-2.5 text-left transition-colors',
                    isTop
                      ? 'border-coral bg-butter/15 shadow-pill'
                      : 'border-white/40 bg-white/60 hover:bg-butter/8',
                  )}
                >
                  <span className={`shrink-0 font-display font-bold ${isTop ? 'text-coral' : 'text-ink-soft'}`}>
                    #{i + 1}
                  </span>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-display font-bold text-ink truncate">{prediction.label}</span>
                      {isTop ? <Crown size={12} className="text-butter" /> : null}
                    </div>
                    {prediction.cn ? (
                      <div className="mt-0.5 text-[13px] text-ink/75 truncate">{prediction.cn}</div>
                    ) : null}
                  </div>
                  <div className="flex items-end gap-1.5 text-right">
                    <ConfidenceBar confidence={prediction.confidence} className="w-[110px]" />
                    <span className="w-9 font-display font-bold text-[13px] text-ink">
                      {formatPct(prediction.confidence)}
                    </span>
                  </div>
                </motion.button>
              )
            })}
          </div>
          {shown.length === 0 ? (
            <p className="rounded-2xl border border-ink/8 bg-white/70 px-4 py-3 text-sm font-semibold text-ink-soft">
              没有超过 1% 置信度的候选词，换一张主体更清晰的照片试试。
            </p>
          ) : null}
          <p className="mt-3 text-[11px] font-semibold leading-relaxed text-ink-soft">
            点击类别查看词卡并收藏，主体贴纸会一起贴进手账本；只展示置信度大于 1% 的候选（最多 5 个），由本地 CLIP 模型零样本匹配 400 个常用词，仅供参考。
          </p>
        </div>
      )}
    </motion.div>
  )
}

function formatPct(confidence: number) {
  const pct = clamp01(confidence) * 100
  return `${pct < 1 ? pct.toFixed(1) : Math.round(pct)}%`
}

export function StickerBoard({ savedWords }: { savedWords: Set<string> }) {
  const reduce = useReducedMotion()
  const status = useAppStore((s) => s.status)
  const result = useAppStore((s) => s.result)
  const error = useAppStore((s) => s.error)
  const colorOverrides = useAppStore((s) => s.colorOverrides)
  const setSelectedWord = useAppStore((s) => s.setSelectedWord)
  const setHoveredWord = useAppStore((s) => s.setHoveredWord)
  const openMenu = useAppStore((s) => s.openMenu)
  const openDrawer = useAppStore((s) => s.openDrawer)

  const words = result?.words ?? []
  const done = status === 'done' && result !== null
  const busy = status === 'compressing' || status === 'scanning'
  const predictions = result?.predictions ?? []
  // 分类结果（含低置信度 uncertain：候选被阈值过滤后 predictions 可能为空）以贴纸地址 / provider 判定
  const isClassification = Boolean(
    result &&
      !result.demo &&
      !result.fallback &&
      (result.sticker_url || predictions.length > 0 || result.provider === 'local-clip'),
  )
  const uncertain = result?.uncertain ?? false
  const topWord = result?.words[0]
  const stickerUrl = result?.sticker_url || topWord?.crop_url || ''
  const topConfidence = predictions[0]?.confidence ?? topWord?.confidence ?? 0

  return (
    <section id="sticker-board" className="paper-card relative flex min-h-[560px] scroll-mt-3 flex-col rounded-[30px] p-4 sm:p-6">
      <span className="tape-sage tape absolute -top-2.5 right-10 h-5 w-24 rotate-2 rounded-[3px] opacity-90" />

      <div className="mb-4 flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-2.5">
          <span className="flex h-8 w-8 items-center justify-center rounded-full bg-sage/35 font-display text-sm font-extrabold text-ink">
            02
          </span>
          <div>
            <h2 className="text-[19px] font-extrabold leading-tight tracking-wide text-ink">手账贴纸</h2>
            <p className="font-display text-[10px] font-semibold uppercase tracking-[0.28em] text-ink-soft">
              Sticker Board
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {done ? (
            <>
              <span className="rounded-full bg-butter/55 px-3 py-1.5 text-xs font-bold text-ink">
                {isClassification
                  ? uncertain
                    ? '无法确定'
                    : `置信度 ${Math.round(topConfidence * 100)}%`
                  : `识别到 ${words.length} 个单词`}
              </span>
              {result?.cached ? (
                <span className="rounded-full bg-sage/25 px-3 py-1.5 text-xs font-bold text-ink">缓存命中</span>
              ) : null}
              {result?.demo ? (
                <span className="rounded-full bg-white/80 px-3 py-1.5 text-xs font-bold text-ink-soft shadow-pill">示例场景</span>
              ) : null}
              {result && (result.provider === 'mock' || result.fallback) ? (
                <span className="rounded-full bg-paper-2 px-3 py-1.5 text-xs font-bold text-ink-soft">
                  {result.fallback ? '识别服务不可用' : '演示数据'}
                </span>
              ) : null}
            </>
          ) : null}
          {busy ? (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-butter/55 px-3 py-1.5 text-xs font-bold text-ink">
              <LoaderCircle size={13} className="animate-spin" />
              {status === 'compressing' ? '压缩中' : '识别中'}
            </span>
          ) : null}
          <button
            type="button"
            onClick={() => openDrawer('journal')}
            className="inline-flex items-center gap-1.5 rounded-full border border-ink/8 bg-white/85 px-3 py-1.5 text-xs font-bold text-ink shadow-pill transition-colors hover:bg-butter/35"
          >
            <BookHeart size={14} className="text-coral" />
            手账本
            <span className="rounded-full bg-coral/15 px-1.5 py-0.5 text-[10px] font-extrabold text-coral">
              {savedWords.size}
            </span>
          </button>
        </div>
      </div>

      <div className="paper-canvas relative flex flex-1 flex-col rounded-[24px] border border-ink/8 p-4 sm:p-5">
        <AnimatePresence mode="wait">
          {status === 'idle' ? (
            <motion.div
              key="idle"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="flex flex-1 flex-col items-center justify-center py-6 text-center"
            >
              <div className="relative mb-1 flex items-end justify-center">
                <GhostSticker word="word" rotate={-8} className="translate-y-2 -rotate-6" />
                <DoodleEmpty className="relative z-10 -mx-4 w-44 sm:w-52" />
                <GhostSticker word="cozy" rotate={7} className="translate-y-3 rotate-6" />
              </div>
              <h3 className="mt-3 text-lg font-extrabold tracking-wide text-ink">还没有贴纸</h3>
              <p className="mt-1.5 max-w-xs text-sm leading-relaxed text-ink-soft">
                上传一张生活照片，或者点左边的示例场景，
                <br />
                单词就会变成贴纸落在这本手账里。
              </p>
              <div className="mt-4 inline-flex items-center gap-1.5 rounded-full bg-white/80 px-3.5 py-1.5 text-[11px] font-bold text-ink-soft shadow-pill">
                <Sparkles size={13} className="text-butter" />
                点击贴纸看词卡 · 长按或右键收藏
              </div>
            </motion.div>
          ) : null}

          {busy ? (
            <motion.div
              key="busy"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="flex flex-1 flex-col"
            >
              <div className="mb-4 flex items-center justify-center gap-2 text-sm font-bold text-ink">
                <ScanLine size={17} className="text-coral" />
                {status === 'compressing' ? '正在压缩图片，马上开始识别…' : '正在识别画面里的单词，贴纸马上就好…'}
              </div>
              <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-3">
                {[0, 1, 2].map((i) => (
                  <SkeletonCard key={i} index={i} />
                ))}
              </div>
              <p className="mt-5 text-center text-xs font-semibold text-ink-soft">
                示例图约 0.4 秒 · 同一张图再次上传走缓存，约 2 毫秒
              </p>
            </motion.div>
          ) : null}

          {status === 'error' ? (
            <motion.div
              key="error"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              className="flex flex-1 flex-col items-center justify-center py-6 text-center"
            >
              <DoodleError className="w-44 sm:w-48" />
              <h3 className="mt-2 text-lg font-extrabold tracking-wide text-ink">识别走神了</h3>
              <p className="mt-1.5 max-w-sm text-sm leading-relaxed text-ink-soft">
                {error || '图片没有识别成功，换一张试试吧。'}
              </p>
              <div className="mt-4 w-full max-w-sm rounded-2xl border border-ink/8 bg-white/80 p-3.5 text-left text-xs leading-relaxed text-ink-soft">
                <p className="mb-1 flex items-center gap-1.5 font-bold text-ink">
                  <TriangleAlert size={14} className="text-coral" />
                  可以这样排查
                </p>
                <p>1. 确认后端已启动：在 WordJournal 目录运行 run.bat（端口 8010）。</p>
                <p>2. 换一张 JPG / PNG / WebP 图片，或直接点左侧示例场景。</p>
              </div>
            </motion.div>
          ) : null}

          {done && !isClassification && words.length === 0 ? (
            <motion.div
              key="empty-result"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              className="flex flex-1 flex-col items-center justify-center py-6 text-center"
            >
              <DoodleEmpty className="w-44 sm:w-48" />
              <h3 className="mt-2 text-lg font-extrabold tracking-wide text-ink">
                {result?.fallback ? '识别服务暂时不可用' : '这张图里没有找到单词'}
              </h3>
              <p className="mt-1.5 max-w-xs text-sm leading-relaxed text-ink-soft">
                {result?.fallback
                  ? '本地识别模型没有就绪，请确认 backend/models/ 权重存在后重启服务（run.bat）。'
                  : '换一张主体更清晰、光线更亮的照片，或者试试左边的示例场景。'}
              </p>
            </motion.div>
          ) : null}

          {done && isClassification ? (
            <motion.div key="classify" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="flex flex-1 flex-col">
              <ClassifyPanel
                predictions={predictions}
                uncertain={uncertain}
                topWord={topWord}
                stickerUrl={stickerUrl}
                onOpen={setSelectedWord}
              />
            </motion.div>
          ) : null}

          {done && !isClassification && words.length > 0 ? (
            <motion.div key="done" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="flex flex-1 flex-col">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2 px-1">
                <p className="flex items-center gap-1.5 text-xs font-bold text-ink-soft">
                  <MousePointerClick size={14} className="text-coral" />
                  点击贴纸翻开词卡，悬停可在左侧原图定位
                </p>
                <p className="hidden text-[11px] font-semibold text-ink-soft sm:block">长按 / 右键：收藏 · 换配色</p>
              </div>

              <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
                {words.map((w, i) => (
                  <Sticker
                    key={`${w.word}-${i}`}
                    word={w}
                    index={i}
                    color={colorOverrides[w.word] ?? defaultStickerColor(w.category)}
                    saved={savedWords.has(w.word)}
                    onOpen={setSelectedWord}
                    onMenu={(word, x, y) => openMenu({ word, x, y })}
                    onHover={setHoveredWord}
                  />
                ))}
              </div>

              <div className="mt-6 flex flex-wrap items-center justify-center gap-2 text-[11px] font-semibold text-ink-soft">
                <span className="rounded-full bg-white/75 px-3 py-1 shadow-pill">
                  共 {words.length} 个 · {Array.from(new Set(words.map((w) => categoryMeta(w.category).label))).join(' / ')}
                </span>
                {!reduce ? (
                  <span className="inline-flex items-center gap-1">
                    <Sparkles size={12} className="text-butter" />
                    贴纸会按 70ms 错峰弹入
                  </span>
                ) : null}
              </div>
            </motion.div>
          ) : null}
        </AnimatePresence>
      </div>
    </section>
  )
}
