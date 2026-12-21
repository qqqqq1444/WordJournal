import { motion, type HTMLMotionProps } from 'framer-motion'
import type { ReactNode } from 'react'
import { cn } from '../../lib/utils'

type Variant = 'primary' | 'secondary' | 'ghost' | 'soft'
type Size = 'sm' | 'md' | 'lg'

interface ButtonProps extends Omit<HTMLMotionProps<'button'>, 'children'> {
  variant?: Variant
  size?: Size
  icon?: ReactNode
  children?: ReactNode
}

const VARIANTS: Record<Variant, string> = {
  primary:
    'bg-coral text-white shadow-[0_4px_0_-1px_rgba(176,86,64,0.55)] hover:bg-[#d76f54] active:shadow-[0_2px_0_-1px_rgba(176,86,64,0.55)]',
  secondary: 'bg-white text-ink border border-ink/10 shadow-pill hover:bg-paper-2',
  ghost: 'bg-transparent text-ink hover:bg-ink/[0.06]',
  soft: 'bg-butter/55 text-ink hover:bg-butter/80 border border-white/60',
}

const SIZES: Record<Size, string> = {
  sm: 'h-9 px-3.5 text-[13px] gap-1.5',
  md: 'h-11 px-5 text-sm gap-2',
  lg: 'h-[52px] px-6 text-base gap-2.5',
}

export function Button({
  variant = 'primary',
  size = 'md',
  icon,
  children,
  className,
  disabled,
  type = 'button',
  ...rest
}: ButtonProps) {
  return (
    <motion.button
      type={type}
      disabled={disabled}
      whileHover={disabled ? undefined : { y: -1.5 }}
      whileTap={disabled ? undefined : { scale: 0.95 }}
      transition={{ type: 'spring', stiffness: 460, damping: 24 }}
      className={cn(
        'inline-flex select-none items-center justify-center rounded-full font-bold tracking-wide transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-50',
        VARIANTS[variant],
        SIZES[size],
        className,
      )}
      {...rest}
    >
      {icon ? <span className="flex shrink-0 items-center justify-center">{icon}</span> : null}
      {children}
    </motion.button>
  )
}
