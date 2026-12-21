import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useMemo, useState } from 'react'
import { api } from './api'
import type { JournalItem, JournalPayload } from './types'
import { useAppStore } from '../store/useAppStore'

export function useSavedWords(): Set<string> {
  const q = useQuery({
    queryKey: ['journalWords'],
    queryFn: api.journalWords,
    staleTime: 8000,
  })
  return useMemo(() => new Set(q.data?.words ?? []), [q.data])
}

export function useSaveWord() {
  const qc = useQueryClient()
  const showToast = useAppStore((s) => s.showToast)
  return useMutation<JournalItem, Error, JournalPayload>({
    mutationFn: (payload) => api.addJournal(payload),
    onSuccess: (item) => {
      qc.invalidateQueries({ queryKey: ['journal'] })
      qc.invalidateQueries({ queryKey: ['journalWords'] })
      qc.invalidateQueries({ queryKey: ['stats'] })
      showToast({
        message: `「${item.word}」已贴进手账本`,
        kind: 'success',
        actionLabel: '打开手账',
        onAction: () => useAppStore.getState().openDrawer('journal'),
      })
    },
    onError: (err) => showToast({ message: err.message || '收藏失败，请重试', kind: 'error' }),
  })
}

export function useDebouncedValue<T>(value: T, delay = 250): T {
  const [debounced, setDebounced] = useState(value)
  useEffect(() => {
    const t = window.setTimeout(() => setDebounced(value), delay)
    return () => window.clearTimeout(t)
  }, [value, delay])
  return debounced
}

export function useMediaQuery(query: string): boolean {
  const [matches, setMatches] = useState(() => (typeof window !== 'undefined' ? window.matchMedia(query).matches : false))
  useEffect(() => {
    const mq = window.matchMedia(query)
    const onChange = () => setMatches(mq.matches)
    onChange()
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [query])
  return matches
}
