/** 手绘感 SVG 插画：空态 / 错误态 / 上传引导（零图片依赖）。 */
import { cn } from '../lib/utils'

const INK = '#3D405B'
const CORAL = '#E07A5F'
const SAGE = '#81B29A'
const BUTTER = '#F2CC8F'
const PAPER = '#FDF8F2'

export function DoodleCamera({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 180 140" fill="none" className={cn('h-auto', className)} aria-hidden="true">
      <ellipse cx="90" cy="124" rx="62" ry="8" fill={INK} opacity="0.08" />
      {/* 相机机身 */}
      <g transform="rotate(-4 90 74)">
        <rect x="30" y="44" width="120" height="76" rx="18" fill={PAPER} stroke={INK} strokeWidth="3.5" />
        <rect x="30" y="44" width="120" height="24" rx="12" fill={BUTTER} stroke={INK} strokeWidth="3.5" />
        <path d="M62 44 L70 30 H98 L106 44" fill={PAPER} stroke={INK} strokeWidth="3.5" strokeLinejoin="round" />
        <rect x="118" y="34" width="16" height="8" rx="4" fill={CORAL} stroke={INK} strokeWidth="3" />
        <circle cx="90" cy="84" r="25" fill={SAGE} stroke={INK} strokeWidth="3.5" />
        <circle cx="90" cy="84" r="14" fill={PAPER} stroke={INK} strokeWidth="3" />
        <circle cx="97" cy="77" r="4.5" fill={CORAL} />
        <circle cx="46" cy="58" r="4" fill={CORAL} />
        <circle cx="136" cy="58" r="4" fill={SAGE} />
        <path d="M50 98 C 56 94, 62 94, 68 98" stroke={INK} strokeWidth="3" strokeLinecap="round" opacity="0.4" />
      </g>
      {/* 贴纸星星 */}
      <g transform="rotate(12 146 28)">
        <path d="M146 14 L150 24 L160 25 L152 32 L155 42 L146 36 L137 42 L140 32 L132 25 L142 24 Z" fill={BUTTER} stroke={INK} strokeWidth="2.6" strokeLinejoin="round" />
      </g>
      <path d="M22 24 L26 32 L34 36 L26 40 L22 48 L18 40 L10 36 L18 32 Z" fill={CORAL} />
      <circle cx="44" cy="16" r="3.5" fill={SAGE} />
      <path d="M160 66 Q 166 58 172 66" stroke={SAGE} strokeWidth="3" strokeLinecap="round" />
      <path d="M6 78 Q 12 70 18 78" stroke={CORAL} strokeWidth="3" strokeLinecap="round" />
    </svg>
  )
}

export function DoodleEmpty({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 200 160" fill="none" className={cn('h-auto', className)} aria-hidden="true">
      <ellipse cx="100" cy="142" rx="68" ry="9" fill={INK} opacity="0.07" />
      {/* 空白贴纸 */}
      <g transform="rotate(-5 100 84)">
        <rect x="52" y="30" width="96" height="104" rx="18" fill="#FFFFFF" stroke={INK} strokeWidth="3.2" />
        <rect x="61" y="39" width="78" height="86" rx="12" fill={BUTTER} opacity="0.55" stroke={INK} strokeWidth="2" strokeDasharray="5 5" />
        <path d="M100 72 C 96 62, 80 64, 80 78 C 80 90, 100 102, 100 102 C 100 102, 120 90, 120 78 C 120 64, 104 62, 100 72 Z" fill={CORAL} stroke={INK} strokeWidth="2.8" strokeLinejoin="round" />
        <path d="M94 110 H106" stroke={INK} strokeWidth="3" strokeLinecap="round" opacity="0.35" />
        <rect x="76" y="24" width="48" height="13" rx="3" fill={SAGE} opacity="0.85" transform="rotate(3 100 30)" />
      </g>
      {/* 小铅笔 */}
      <g transform="rotate(32 162 96)">
        <rect x="150" y="54" width="12" height="46" rx="3" fill={CORAL} stroke={INK} strokeWidth="2.6" />
        <path d="M150 54 L156 42 L162 54 Z" fill={PAPER} stroke={INK} strokeWidth="2.6" strokeLinejoin="round" />
        <rect x="150" y="96" width="12" height="8" rx="2" fill={SAGE} stroke={INK} strokeWidth="2.6" />
      </g>
      {/* 星星与点 */}
      <path d="M38 44 L41 52 L49 55 L41 58 L38 66 L35 58 L27 55 L35 52 Z" fill={SAGE} />
      <circle cx="168" cy="44" r="5" fill={BUTTER} stroke={INK} strokeWidth="2.4" />
      <path d="M28 104 Q 34 96 40 104" stroke={CORAL} strokeWidth="3" strokeLinecap="round" />
      <circle cx="162" cy="128" r="3" fill={INK} opacity="0.3" />
    </svg>
  )
}

export function DoodleError({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 180 140" fill="none" className={cn('h-auto', className)} aria-hidden="true">
      <ellipse cx="90" cy="124" rx="56" ry="8" fill={INK} opacity="0.07" />
      <g transform="rotate(4 90 72)">
        <path d="M46 38 H134 L122 110 H58 Z" fill={PAPER} stroke={INK} strokeWidth="3.4" strokeLinejoin="round" />
        <path d="M134 38 L122 110 L140 100 L146 52 Z" fill={BUTTER} stroke={INK} strokeWidth="3.4" strokeLinejoin="round" transform="translate(-12 0)" opacity="0" />
        <path d="M84 56 L88 74 H92 L96 56 Z" fill={CORAL} stroke={INK} strokeWidth="2.8" strokeLinejoin="round" />
        <circle cx="90" cy="86" r="4.5" fill={INK} />
        <path d="M62 98 C 70 92, 76 92, 84 98" stroke={INK} strokeWidth="3" strokeLinecap="round" opacity="0.3" />
        <path d="M98 98 C 106 92, 112 92, 120 98" stroke={INK} strokeWidth="3" strokeLinecap="round" opacity="0.3" />
        <rect x="64" y="24" width="52" height="13" rx="3" fill={CORAL} opacity="0.8" transform="rotate(-4 90 30)" />
      </g>
      {/* 创可贴 */}
      <g transform="rotate(-24 140 96)">
        <rect x="120" y="88" width="40" height="16" rx="8" fill={BUTTER} stroke={INK} strokeWidth="2.6" />
        <rect x="134" y="92" width="12" height="8" rx="2" fill={PAPER} stroke={INK} strokeWidth="2" />
      </g>
      <path d="M30 40 L33 48 L41 51 L33 54 L30 62 L27 54 L19 51 L27 48 Z" fill={SAGE} />
      <circle cx="154" cy="36" r="4" fill={CORAL} />
      <path d="M24 92 Q 30 84 36 92" stroke={SAGE} strokeWidth="3" strokeLinecap="round" />
    </svg>
  )
}

export function DoodleJournal({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 160 130" fill="none" className={cn('h-auto', className)} aria-hidden="true">
      <ellipse cx="80" cy="116" rx="52" ry="7" fill={INK} opacity="0.07" />
      <g transform="rotate(-3 80 64)">
        <rect x="34" y="24" width="88" height="86" rx="14" fill={SAGE} stroke={INK} strokeWidth="3.2" />
        <rect x="46" y="30" width="78" height="80" rx="12" fill="#FFFFFF" stroke={INK} strokeWidth="3.2" />
        <rect x="58" y="44" width="52" height="8" rx="4" fill={BUTTER} />
        <rect x="58" y="60" width="40" height="6" rx="3" fill={INK} opacity="0.25" />
        <rect x="58" y="74" width="46" height="6" rx="3" fill={INK} opacity="0.18" />
        <path d="M70 24 V46 L78 39 L86 46 V24" fill={CORAL} stroke={INK} strokeWidth="2.8" strokeLinejoin="round" />
        <circle cx="108" cy="86" r="10" fill={SAGE} opacity="0.8" />
        <path d="M108 81 V91 M103 86 H113" stroke={PAPER} strokeWidth="3" strokeLinecap="round" />
      </g>
      <path d="M144 24 L147 32 L155 35 L147 38 L144 46 L141 38 L133 35 L141 32 Z" fill={BUTTER} />
      <circle cx="20" cy="44" r="4" fill={CORAL} />
    </svg>
  )
}
