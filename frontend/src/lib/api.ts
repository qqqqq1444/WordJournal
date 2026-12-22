import type {
  DemoItem,
  Health,
  JournalItem,
  JournalPage,
  JournalPayload,
  JournalWords,
  RecognizeResult,
  Stats,
} from './types'

const BASE = (import.meta.env.VITE_API_BASE as string | undefined) ?? ''

export class ApiError extends Error {
  code: string
  status: number

  constructor(message: string, code = 'request_failed', status = 0) {
    super(message)
    this.name = 'ApiError'
    this.code = code
    this.status = status
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let resp: Response
  try {
    resp = await fetch(`${BASE}${path}`, {
      ...init,
      headers: { Accept: 'application/json', ...(init?.headers ?? {}) },
    })
  } catch (err) {
    if ((err as Error)?.name === 'AbortError') throw err
    throw new ApiError('连不上本地服务，请确认后端已启动（127.0.0.1:8010）', 'network_error', 0)
  }
  let data: unknown = null
  const text = await resp.text()
  if (text) {
    try {
      data = JSON.parse(text)
    } catch {
      data = null
    }
  }
  if (!resp.ok) {
    const err = (data as { error?: { code?: string; message?: string } } | null)?.error
    throw new ApiError(err?.message || '请求失败，请稍后重试', err?.code || `http_${resp.status}`, resp.status)
  }
  return data as T
}

export const api = {
  health: () => request<Health>('/api/health'),

  demos: () => request<DemoItem[]>('/api/demos'),

  recognize: (blob: Blob, filename: string, signal?: AbortSignal) => {
    const form = new FormData()
    form.append('file', blob, filename)
    return request<RecognizeResult>('/api/recognize', { method: 'POST', body: form, signal })
  },

  journal: (params: { cursor?: number | null; limit?: number; q?: string; collection?: string }) => {
    const sp = new URLSearchParams()
    if (params.cursor) sp.set('cursor', String(params.cursor))
    if (params.limit) sp.set('limit', String(params.limit))
    if (params.q) sp.set('q', params.q)
    if (params.collection) sp.set('collection', params.collection)
    return request<JournalPage>(`/api/journal?${sp.toString()}`)
  },

  journalWords: () => request<JournalWords>('/api/journal/words'),

  addJournal: (payload: JournalPayload) =>
    request<JournalItem>('/api/journal', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),

  updateJournal: (id: number, payload: Partial<JournalPayload> & { note?: string; collection?: string }) =>
    request<JournalItem>(`/api/journal/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),

  swapJournal: (aId: number, bId: number) =>
    request<{ items: JournalItem[] }>('/api/journal/swap', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ a_id: aId, b_id: bId }),
    }),

  deleteJournal: (id: number) => request<{ ok: boolean; id: number }>(`/api/journal/${id}`, { method: 'DELETE' }),

  stats: () => request<Stats>('/api/stats'),
}
