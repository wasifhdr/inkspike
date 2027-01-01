import type {
  Draft,
  DraftListResponse,
  FilterKind,
  McpSettingsResponse,
  Reaction,
  SortKind,
} from '../../shared/types'

export class ApiError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, {
    credentials: 'include',
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
  })

  if (res.status === 204) {
    return undefined as T
  }

  const text = await res.text()
  const data = text ? JSON.parse(text) : null

  if (!res.ok) {
    const message =
      (data && typeof data.error === 'string' && data.error) ||
      `Request failed with status ${res.status}`
    throw new ApiError(res.status, message)
  }

  return data as T
}

export interface AuthUser {
  id: string
  email: string
}

export const api = {
  auth: {
    me: () => request<{ authenticated: boolean; user: AuthUser }>('/api/auth/me'),
    login: (email: string, password: string) =>
      request<{ authenticated: boolean; user: AuthUser }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      }),
    logout: () =>
      request<{ ok: boolean }>('/api/auth/logout', {
        method: 'POST',
      }),
    changePassword: (currentPassword: string, newPassword: string) =>
      request<{ ok: boolean }>('/api/auth/password', {
        method: 'POST',
        body: JSON.stringify({ currentPassword, newPassword }),
      }),
  },

  drafts: {
    list: (params: { filter?: FilterKind; q?: string; tag?: string; sort?: SortKind }) => {
      const sp = new URLSearchParams()
      if (params.filter && params.filter !== 'all') sp.set('filter', params.filter)
      if (params.q?.trim()) sp.set('q', params.q.trim())
      if (params.tag?.trim()) sp.set('tag', params.tag.trim())
      if (params.sort && params.sort !== 'newest') sp.set('sort', params.sort)
      const qs = sp.toString()
      return request<DraftListResponse>(`/api/drafts${qs ? `?${qs}` : ''}`)
    },
    get: (id: string) => request<Draft>(`/api/drafts/${encodeURIComponent(id)}`),
    create: (payload: {
      title: string
      agentBody: string
      sourceThreadId?: string
      sourceThreadTitle?: string
      sourceThreadLink?: string
      sourceMachine?: string
      sourceAgent?: string
      tags?: string[]
    }) =>
      request<{ draft: Draft; deduplicated: boolean }>('/api/drafts', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    patch: (
      id: string,
      payload: {
        title?: string
        userBody?: string | null
        reaction?: Reaction | null
        reactionNote?: string
        postedToX?: boolean
        sourceThreadId?: string
        sourceThreadTitle?: string
        sourceThreadLink?: string
        sourceMachine?: string
        tags?: string[]
      },
    ) =>
      request<Draft>(`/api/drafts/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }),
    delete: (id: string, permanent = false) =>
      request<{ deleted: boolean; id: string }>(
        `/api/drafts/${encodeURIComponent(id)}${permanent ? '?permanent=1' : ''}`,
        { method: 'DELETE' },
      ),
    restore: (id: string) =>
      request<Draft>(`/api/drafts/${encodeURIComponent(id)}/restore`, {
        method: 'POST',
      }),
    exportAll: () => request<Record<string, unknown>>('/api/drafts/export'),
  },

  mcp: {
    getSettings: () => request<McpSettingsResponse>('/api/settings/mcp'),
    rotateToken: () =>
      request<{ token: string; tokenUpdatedAt: string }>('/api/settings/mcp/rotate', {
        method: 'POST',
      }),
  },
}
