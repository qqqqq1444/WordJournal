import { motion, useReducedMotion } from 'framer-motion'
import { BookHeart, CalendarHeart, Clock3, ScanLine, Sparkles, Zap } from 'lucide-react'
import type { ReactNode } from 'react'
import type { Stats } from '../../lib/types'
import { cn } from '../../lib/utils'

interface StatsPanelProps {
  stats?: Stats
  loading?: boolean
}

function MetricCard({
  label,
  value,
  sub,
  icon,
  accent,
  children,
}: {
  label: string
  value: string
  sub?: string
  icon: ReactNode
  accent: string
  children?: ReactNode
}) {
  return (
    <div className="rounded-2xl border border-ink/8 bg-white/80 p-3.5 shadow-pill">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-bold tracking-wide text-ink-soft">{label}</span>
        <span className={cn('flex h-8 w-8 items-center justify-center rounded-xl', accent)}>{icon}</span>
      </div>
      <div className="mt-2 font-display text-[30px] font-bold leading-none text-ink">{value}</div>
      {sub ? <div className="mt-1.5 text-[11px] font-semibold text-ink-soft">{sub}</div> : null}
      {children}
    </div>
  )
}

export function StatsPanel({ stats, loading }: StatsPanelProps) {
  const reduce = useReducedMotion()

  if (loading || !stats) {
    return (
      <div className="space-y-3">
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="shimmer h-[112px] rounded-2xl border border-white" />
          ))}
        </div>
        <div className="shimmer h-[190px] rounded-2xl border border-white" />
      </div>
    )
  }

  const maxDay = Math.max(1, ...stats.days.map((d) => d.count))
  const ratePct = Math.round(stats.cache_hit_rate * 100)
  const hasScans = stats.scans > 0

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <MetricCard
          label="累计扫描"
          value={String(stats.scans)}
          sub={hasScans ? `已识别 ${stats.recognitions} 张不同图片` : '等待第一张照片'}
          icon={<ScanLine size={17} className="text-ink" />}
          accent="bg-butter/60"
        />
        <MetricCard
          label="缓存命中率"
          value={hasScans ? `${ratePct}%` : '—'}
          sub={`命中 ${stats.cache_hits} 次 · SHA-256 + dHash`}
          icon={<Zap size={17} className="text-ink" />}
          accent="bg-sage/30"
        >
          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-ink/8">
            <motion.div
              className="h-full rounded-full bg-sage"
              initial={{ width: 0 }}
              animate={{ width: `${Math.min(100, ratePct)}%` }}
              transition={reduce ? undefined : { duration: 0.6, ease: 'easeOut' }}
            />
          </div>
        </MetricCard>
        <MetricCard
          label="收藏贴纸"
          value={String(stats.saved_total)}
          sub={`去重单词 ${stats.unique_words} 个`}
          icon={<BookHeart size={17} className="text-ink" />}
          accent="bg-coral/20"
        />
        <MetricCard
          label="今日收藏"
          value={String(stats.saves_today)}
          sub={
            stats.mock
              ? '演示模式 · 本地词库'
              : stats.provider === 'local-classify'
                ? '本地识别 · MobileNetV3 ImageNet'
                : `Provider · ${stats.provider}`
          }
          icon={<CalendarHeart size={17} className="text-ink" />}
          accent="bg-paper-2"
        />
      </div>

      <div className="grid gap-3 lg:grid-cols-[1.15fr_1fr]">
        <div className="rounded-2xl border border-ink/8 bg-white/80 p-4 shadow-pill">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="flex items-center gap-1.5 text-sm font-extrabold text-ink">
              <Clock3 size={15} className="text-coral" />
              最近 7 天扫描
            </h3>
            <span className="text-[11px] font-semibold text-ink-soft">后端聚合 · 按天分组</span>
          </div>
          <div className="flex h-[132px] items-end gap-2">
            {stats.days.map((d, i) => {
              const isToday = i === stats.days.length - 1
              const h = d.count > 0 ? Math.max(8, Math.round((d.count / maxDay) * 88)) : 4
              return (
                <div key={d.date} className="flex h-full flex-1 flex-col items-center justify-end gap-1.5" title={`${d.date} 扫描 ${d.count} 次`}>
                  <span className={cn('text-[11px] font-bold', d.count > 0 ? 'text-ink' : 'text-ink-soft/50')}>
                    {d.count}
                  </span>
                  <motion.div
                    className={cn(
                      'w-full max-w-[30px] rounded-t-[10px]',
                      isToday ? 'bg-coral' : d.count > 0 ? 'bg-sage/75' : 'bg-ink/10',
                    )}
                    style={{ height: `${h}%`, transformOrigin: 'bottom' }}
                    initial={reduce ? undefined : { scaleY: 0 }}
                    animate={{ scaleY: 1 }}
                    transition={{ delay: i * 0.05, type: 'spring', stiffness: 240, damping: 22 }}
                  />
                  <span className={cn('text-[11px] font-bold', isToday ? 'text-coral' : 'text-ink-soft')}>{d.label}</span>
                </div>
              )
            })}
          </div>
        </div>

        <div className="grid gap-3">
          <div className="rounded-2xl border border-ink/8 bg-white/80 p-4 shadow-pill">
            <h3 className="mb-2.5 flex items-center gap-1.5 text-sm font-extrabold text-ink">
              <Sparkles size={14} className="text-butter" />
              常收藏的单词
            </h3>
            {stats.top_words.length ? (
              <div className="space-y-1.5">
                {stats.top_words.map((w, i) => (
                  <div key={w.word} className="flex items-center gap-2 rounded-xl bg-paper-2/70 px-2.5 py-1.5">
                    <span className="flex h-5 w-5 items-center justify-center rounded-full bg-butter/80 text-[10px] font-extrabold text-ink">
                      {i + 1}
                    </span>
                    <span className="font-display text-[16px] font-bold leading-none text-ink">{w.word}</span>
                    <span className="truncate text-xs text-ink-soft">{w.meaning}</span>
                    <span className="ml-auto shrink-0 rounded-full bg-white px-2 py-0.5 text-[10px] font-bold text-ink-soft">
                      ×{w.count}
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <p className="rounded-xl border border-dashed border-ink/12 px-3 py-4 text-center text-xs font-semibold text-ink-soft">
                还没有收藏记录，去贴第一张贴纸吧
              </p>
            )}
          </div>

          <div className="rounded-2xl border border-ink/8 bg-white/80 p-4 shadow-pill">
            <h3 className="mb-2 text-sm font-extrabold text-ink">手账合集</h3>
            {stats.collections.length ? (
              <div className="flex flex-wrap gap-1.5">
                {stats.collections.map((c) => (
                  <span key={c.name} className="rounded-full bg-sage/20 px-2.5 py-1 text-[11px] font-bold text-ink">
                    {c.name} · {c.count}
                  </span>
                ))}
              </div>
            ) : (
              <p className="text-xs font-semibold text-ink-soft">收藏时会自动放进「默认」合集</p>
            )}
          </div>
        </div>
      </div>

      <p className="text-center text-[11px] font-semibold text-ink-soft">
        所有指标由后端 SQL 聚合查询（events / journal 索引）· 不在前端全量遍历
      </p>
    </div>
  )
}
