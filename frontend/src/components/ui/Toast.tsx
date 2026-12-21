import { AnimatePresence, motion } from 'framer-motion'
import { CircleCheck, Info, TriangleAlert, X } from 'lucide-react'
import { useEffect } from 'react'
import { useAppStore } from '../../store/useAppStore'
import { cn } from '../../lib/utils'

export function Toast() {
  const toast = useAppStore((s) => s.toast)
  const dismiss = useAppStore((s) => s.dismissToast)

  useEffect(() => {
    if (!toast) return
    const timer = window.setTimeout(() => dismiss(toast.id), toast.actionLabel ? 5200 : 3200)
    return () => window.clearTimeout(timer)
  }, [toast, dismiss])

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-24 z-[80] flex justify-center px-4 lg:bottom-28">
      <AnimatePresence>
        {toast ? (
          <motion.div
            key={toast.id}
            initial={{ opacity: 0, y: 18, scale: 0.94 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 12, scale: 0.96 }}
            transition={{ type: 'spring', stiffness: 380, damping: 28 }}
            className="pointer-events-auto flex max-w-[92vw] items-center gap-2.5 rounded-2xl border border-ink/10 bg-white px-4 py-3 text-sm font-semibold text-ink shadow-float sm:max-w-md"
            role="status"
            aria-live="polite"
          >
            <span
              className={cn(
                'flex h-7 w-7 shrink-0 items-center justify-center rounded-full',
                toast.kind === 'success' && 'bg-sage/20 text-sage',
                toast.kind === 'error' && 'bg-coral/15 text-coral',
                toast.kind === 'info' && 'bg-butter/40 text-ink',
              )}
            >
              {toast.kind === 'success' ? (
                <CircleCheck size={18} />
              ) : toast.kind === 'error' ? (
                <TriangleAlert size={17} />
              ) : (
                <Info size={17} />
              )}
            </span>
            <span className="min-w-0 flex-1 leading-snug">{toast.message}</span>
            {toast.actionLabel ? (
              <button
                type="button"
                onClick={() => {
                  toast.onAction?.()
                  dismiss(toast.id)
                }}
                className="shrink-0 rounded-full bg-ink px-3 py-1 text-xs font-bold text-paper transition-colors hover:bg-ink/85"
              >
                {toast.actionLabel}
              </button>
            ) : null}
            <button
              type="button"
              aria-label="关闭提示"
              onClick={() => dismiss(toast.id)}
              className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-ink-soft transition-colors hover:bg-ink/5 hover:text-ink"
            >
              <X size={15} />
            </button>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
  )
}
