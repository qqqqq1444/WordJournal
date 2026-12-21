import { motion, useReducedMotion } from 'framer-motion'

const BARS = [0.45, 0.85, 0.6, 1, 0.5]

export function Waveform({ active, className = '' }: { active: boolean; className?: string }) {
  const reduce = useReducedMotion()
  return (
    <span className={`inline-flex h-5 items-center gap-[3px] ${className}`} aria-hidden="true">
      {BARS.map((h, i) => (
        <motion.span
          key={i}
          className="block w-[3px] origin-center rounded-full bg-current"
          style={{ height: `${Math.round(h * 20)}px` }}
          animate={
            active && !reduce
              ? { scaleY: [0.3, 1, 0.45, 0.9, 0.3] }
              : { scaleY: active ? 0.85 : 0.32 }
          }
          transition={
            active && !reduce
              ? { duration: 0.78, repeat: Infinity, ease: 'easeInOut', delay: i * 0.075 }
              : { duration: 0.18 }
          }
        />
      ))}
    </span>
  )
}
