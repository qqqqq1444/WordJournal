import { BookHeart, CalendarHeart, Camera, Sparkles, WifiOff } from 'lucide-react'
import type { Health, Stats } from '../lib/types'
import { formatDateCN } from '../lib/utils'
import { useAppStore } from '../store/useAppStore'

interface HeaderProps {
  health?: Health
  healthError: boolean
  stats?: Stats
}

export function Header({ health, healthError, stats }: HeaderProps) {
  const openDrawer = useAppStore((s) => s.openDrawer)
  const mock = health?.mock ?? true
  const local = health?.provider ? String(health.provider).startsWith('local') : false

  return (
    <header className="mx-auto flex w-full max-w-[1500px] items-center justify-between gap-3 px-4 pb-3 pt-5 sm:px-6 lg:px-8">
      <div className="flex min-w-0 items-center gap-3">
        <div className="relative flex h-11 w-11 shrink-0 -rotate-6 items-center justify-center rounded-2xl border border-white bg-butter shadow-pill">
          <Camera size={22} strokeWidth={2} className="text-ink" />
          <Sparkles size={13} className="absolute -right-1.5 -top-1.5 rotate-12 text-coral" fill="currentColor" />
        </div>
        <div className="min-w-0">
          <h1 className="truncate text-[23px] font-extrabold leading-none tracking-wide text-ink sm:text-[26px]">
            单词手账
          </h1>
          <p className="mt-1.5 font-display text-[10px] font-semibold uppercase tracking-[0.3em] text-ink-soft">
            Word Journal
          </p>
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-2">
        <span className="hidden items-center gap-1.5 rounded-full border border-ink/8 bg-white/70 px-3.5 py-2 text-xs font-bold text-ink-soft shadow-pill xl:inline-flex">
          <CalendarHeart size={15} className="text-coral" />
          {formatDateCN()}
        </span>

        {stats ? (
          <button
            type="button"
            onClick={() => openDrawer('journal')}
            className="hidden items-center gap-1.5 rounded-full border border-ink/8 bg-white/70 px-3.5 py-2 text-xs font-bold text-ink shadow-pill transition-colors hover:bg-butter/35 sm:inline-flex"
          >
            <BookHeart size={15} className="text-coral" />
            已收藏 {stats.saved_total}
          </button>
        ) : null}

        {healthError ? (
          <span className="inline-flex items-center gap-1.5 rounded-full border border-coral/25 bg-coral/10 px-3 py-2 text-xs font-bold text-coral">
            <WifiOff size={14} />
            后端未连接
          </span>
        ) : (
          <span
            title={
              mock
                ? '当前为示例演示模式'
                : local
                  ? '本地 CLIP ViT-B/32 已就绪：上传照片会返回最可能的单词与置信度，并抠出主体做成贴纸'
                  : `已连接 ${health?.provider ?? 'AI'}`
            }
            className={
              mock
                ? 'inline-flex items-center gap-1.5 rounded-full border border-butter/70 bg-butter/45 px-3 py-2 text-xs font-bold text-ink'
                : 'inline-flex items-center gap-1.5 rounded-full border border-sage/40 bg-sage/20 px-3 py-2 text-xs font-bold text-ink'
            }
          >
            <Sparkles size={13} className={mock ? 'text-coral' : 'text-sage'} />
            {mock ? '演示模式' : local ? '本地识别' : 'AI 已连接'}
          </span>
        )}
      </div>
    </header>
  )
}
