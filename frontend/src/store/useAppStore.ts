import { create } from 'zustand'
import type { RecognizeResult, StickerColor, WordItem } from '../lib/types'

export type AppStatus = 'idle' | 'compressing' | 'scanning' | 'done' | 'error'
export type DrawerTab = 'journal' | 'stats'

export interface AppImage {
  url: string
  name: string
  width: number
  height: number
  size: number
  originalSize: number
  type: string
}

export interface ToastState {
  id: number
  message: string
  kind: 'success' | 'error' | 'info'
  actionLabel?: string
  onAction?: () => void
}

export interface ContextMenuState {
  word: WordItem
  x: number
  y: number
}

interface AppStore {
  status: AppStatus
  error: string | null
  image: AppImage | null
  result: RecognizeResult | null
  hoveredWord: string | null
  selectedWord: WordItem | null
  menu: ContextMenuState | null
  drawerOpen: boolean
  drawerTab: DrawerTab
  colorOverrides: Record<string, StickerColor>
  toast: ToastState | null

  beginUpload: () => void
  setError: (message: string | null) => void
  setImage: (image: AppImage) => void
  setScanning: () => void
  setResult: (result: RecognizeResult) => void
  resetAll: () => void
  setHoveredWord: (word: string | null) => void
  setSelectedWord: (word: WordItem | null) => void
  openMenu: (menu: ContextMenuState) => void
  closeMenu: () => void
  openDrawer: (tab?: DrawerTab) => void
  closeDrawer: () => void
  setDrawerTab: (tab: DrawerTab) => void
  setStickerColor: (word: string, color: StickerColor) => void
  showToast: (toast: Omit<ToastState, 'id' | 'kind'> & { kind?: ToastState['kind'] }) => void
  dismissToast: (id?: number) => void
}

const COLORS_KEY = 'wj_sticker_colors'

function loadColors(): Record<string, StickerColor> {
  try {
    const raw = JSON.parse(localStorage.getItem(COLORS_KEY) || '{}')
    if (raw && typeof raw === 'object') {
      const allowed: StickerColor[] = ['butter', 'coral', 'sage', 'cream']
      const out: Record<string, StickerColor> = {}
      for (const [k, v] of Object.entries(raw)) {
        if (allowed.includes(v as StickerColor)) out[k] = v as StickerColor
      }
      return out
    }
  } catch {
    /* ignore */
  }
  return {}
}

let toastSeq = 0

export const useAppStore = create<AppStore>((set, get) => ({
  status: 'idle',
  error: null,
  image: null,
  result: null,
  hoveredWord: null,
  selectedWord: null,
  menu: null,
  drawerOpen: false,
  drawerTab: 'journal',
  colorOverrides: loadColors(),
  toast: null,

  beginUpload: () =>
    set({
      status: 'compressing',
      error: null,
      result: null,
      hoveredWord: null,
      selectedWord: null,
      menu: null,
    }),
  setError: (message) => set({ status: 'error', error: message }),
  setImage: (image) => set({ image }),
  setScanning: () => set({ status: 'scanning', error: null }),
  setResult: (result) => set({ result, status: 'done', error: null, hoveredWord: null }),
  resetAll: () =>
    set({
      status: 'idle',
      error: null,
      image: null,
      result: null,
      hoveredWord: null,
      selectedWord: null,
      menu: null,
    }),
  setHoveredWord: (word) => set({ hoveredWord: word }),
  setSelectedWord: (word) => set({ selectedWord: word, menu: null }),
  openMenu: (menu) => set({ menu }),
  closeMenu: () => set({ menu: null }),
  openDrawer: (tab) => set((s) => ({ drawerOpen: true, drawerTab: tab ?? s.drawerTab, menu: null })),
  closeDrawer: () => set({ drawerOpen: false }),
  setDrawerTab: (tab) => set({ drawerTab: tab }),
  setStickerColor: (word, color) => {
    const next = { ...get().colorOverrides, [word]: color }
    set({ colorOverrides: next })
    try {
      localStorage.setItem(COLORS_KEY, JSON.stringify(next))
    } catch {
      /* ignore */
    }
  },
  showToast: (toast) => {
    const id = ++toastSeq
    set({ toast: { id, kind: toast.kind ?? 'info', message: toast.message, actionLabel: toast.actionLabel, onAction: toast.onAction } })
  },
  dismissToast: (id) => {
    const cur = get().toast
    if (!cur) return
    if (id !== undefined && cur.id !== id) return
    set({ toast: null })
  },
}))
