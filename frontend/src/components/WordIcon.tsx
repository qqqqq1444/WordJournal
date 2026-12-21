import type { LucideProps } from 'lucide-react'
import { createElement } from 'react'
import { iconForWord } from '../lib/icons'

export function WordIcon({ word, category, ...props }: { word: string; category: string } & LucideProps) {
  return createElement(iconForWord(word, category), props)
}
