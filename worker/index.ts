import { Hono } from 'hono'
import { cors } from 'hono/cors'
import { z } from 'zod'
import type { FilterKind, SortKind } from '../shared/types'
import {
  clearSessionCookie,
  createSession,
  deleteSession,
  getSessionUser,
  resolveActor,
  setSessionCookie,
  verifyMcpBearer,
} from './auth'
import { verifyPassword } from './crypto'
import {
  createDraft,
  ensureBootstrapped,
  getDraftById,
  getFeedbackSummary,
  getMcpStats,
  getMcpTokenInfo,
  getRecentMcpLogs,
  getUserByEmail,
  getUserById,
  hardDeleteDraft,
  listDrafts,
  listSources,
  restoreDraft,
  rotateMcpToken,
  softDeleteDraft,
  updateDraft,
  updateUserPassword,
} from './db'
import type { Env } from './env'
import { handleJsonRpcMessage, MCP_RESOURCES, MCP_TOOLS } from './mcp'

const app = new Hono<{ Bindings: Env }>()

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
})

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1),
  newPassword: z.string().min(8).max(128),
})

const reactionSchema = z.enum(['super_like', 'like', 'dislike'])

const createDraftBodySchema = z.object({
  title: z.string().min(1).max(160),
  agentBody: z.string().min(1).max(10_000),
  userBody: z.string().max(10_000).nullable().optional(),
  sourceThreadId: z.string().max(200).optional(),
  sourceThreadTitle: z.string().max(240).optional(),
  sourceThreadLink: z.string().max(600).optional(),
  sourceMachine: z.string().max(120).optional(),
  sourceAgent: z.string().max(120).optional(),
  sourceKey: z.string().max(200).nullable().optional(),
  tags: z.array(z.string().max(32)).max(10).optional(),
  reaction: reactionSchema.nullable().optional(),
  reactionNote: z.string().max(500).optional(),
})

const patchDraftBodySchema = z.object({
  title: z.string().min(1).max(160).optional(),
  agentBody: z.string().min(1).max(10_000).optional(),
  userBody: z.string().max(10_000).nullable().optional(),
  reaction: reactionSchema.nullable().optional(),
  reactionNote: z.string().max(500).optional(),
  postedToX: z.boolean().optional(),
  sourceThreadId: z.string().max(200).optional(),
  sourceThreadTitle: z.string().max(240).optional(),
  sourceThreadLink: z.string().max(600).optional(),
  sourceMachine: z.string().max(120).optional(),
  sourceAgent: z.string().max(120).optional(),
  tags: z.array(z.string().max(32)).max(10).optional(),
})

// CORS for remote MCP clients (T3 Code, Claude Code, Cursor, Antigravity)
app.use(
  '/api/mcp',
  cors({
    origin: '*',
    allowMethods: ['GET', 'POST', 'DELETE', 'OPTIONS'],
    allowHeaders: [
      'Content-Type',
      'Authorization',
      'X-MCP-Token',
      'Mcp-Session-Id',
      'MCP-Protocol-Version',
      'Accept',
    ],
    exposeHeaders: ['Mcp-Session-Id', 'MCP-Protocol-Version'],
  }),
)

// Bootstrap owner user and MCP token on first API request
app.use('/api/*', async (c, next) => {
  if (c.req.method !== 'OPTIONS') {
    await ensureBootstrapped(c.env)
  }
  await next()
})

app.get('/api/health', (c) => c.json({ ok: true, service: 'inkspike', version: '1.0.0' }))

// --- Auth routes ---

app.post('/api/auth/login', async (c) => {
  const body = await c.req.json().catch(() => null)
  const parsed = loginSchema.safeParse(body)
  if (!parsed.success) {
    return c.json({ error: 'Please enter a valid email address and password.' }, 400)
  }

  const user = await getUserByEmail(c.env.DB, parsed.data.email)
  if (!user) {
    return c.json({ error: 'Invalid email or password.' }, 401)
  }

  const valid = await verifyPassword(parsed.data.password, user.password_hash, user.password_salt)
  if (!valid) {
    return c.json({ error: 'Invalid email or password.' }, 401)
  }

  const token = await createSession(c.env.DB, user.id)
  setSessionCookie(c, token)
  return c.json({ authenticated: true, user: { id: user.id, email: user.email } })
})

app.post('/api/auth/logout', async (c) => {
  await deleteSession(c.env.DB, c.req.raw)
  clearSessionCookie(c)
  return c.json({ ok: true })
})

app.get('/api/auth/me', async (c) => {
  const user = await getSessionUser(c.env.DB, c.req.raw)
  if (!user) {
    return c.json({ authenticated: false }, 401)
  }
  return c.json({ authenticated: true, user })
})

app.post('/api/auth/password', async (c) => {
  const sessionUser = await getSessionUser(c.env.DB, c.req.raw)
  if (!sessionUser) {
    return c.json({ error: 'Sign in required.' }, 401)
  }
  const body = await c.req.json().catch(() => null)
  const parsed = changePasswordSchema.safeParse(body)
  if (!parsed.success) {
    return c.json({ error: 'New password must be at least 8 characters.' }, 400)
  }

  const user = await getUserById(c.env.DB, sessionUser.id)
  if (!user) {
    return c.json({ error: 'Account not found.' }, 404)
  }

  const valid = await verifyPassword(
    parsed.data.currentPassword,
    user.password_hash,
    user.password_salt,
  )
  if (!valid) {
    return c.json({ error: 'Current password is incorrect.' }, 400)
  }

  await updateUserPassword(c.env.DB, user.id, parsed.data.newPassword)
  return c.json({ ok: true })
})

// --- Draft routes (cookie session OR MCP Bearer token) ---

app.get('/api/drafts', async (c) => {
  const auth = await resolveActor(c.env.DB, c.req.raw)
  if (!auth) return c.json({ error: 'Unauthorised.' }, 401)

  const url = new URL(c.req.url)
  const filterParam = (url.searchParams.get('filter') ?? 'all') as FilterKind
  const allowedFilters: FilterKind[] = [
    'all',
    'unrated',
    'super_like',
    'like',
    'dislike',
    'edited',
    'posted',
  ]
  const filter: FilterKind = allowedFilters.includes(filterParam) ? filterParam : 'all'

  const sortParam = (url.searchParams.get('sort') ?? 'newest') as SortKind
  const allowedSorts: SortKind[] = ['newest', 'super_first', 'updated']
  const sort: SortKind = allowedSorts.includes(sortParam) ? sortParam : 'newest'

  const query = url.searchParams.get('q') ?? undefined
  const tag = url.searchParams.get('tag') ?? undefined
  const limit = url.searchParams.get('limit') ? Number(url.searchParams.get('limit')) : undefined
  const offset = url.searchParams.get('offset') ? Number(url.searchParams.get('offset')) : undefined

  const result = await listDrafts(c.env.DB, {
    filter,
    query,
    tag,
    sort,
    limit: Number.isFinite(limit) ? limit : undefined,
    offset: Number.isFinite(offset) ? offset : undefined,
  })
  return c.json(result)
})

app.get('/api/drafts/feedback', async (c) => {
  const auth = await resolveActor(c.env.DB, c.req.raw)
  if (!auth) return c.json({ error: 'Unauthorised.' }, 401)
  return c.json(await getFeedbackSummary(c.env.DB))
})

app.get('/api/drafts/sources', async (c) => {
  const auth = await resolveActor(c.env.DB, c.req.raw)
  if (!auth) return c.json({ error: 'Unauthorised.' }, 401)
  const sources = await listSources(c.env.DB)
  return c.json({ sources, total: sources.length })
})

app.get('/api/drafts/export', async (c) => {
  const auth = await resolveActor(c.env.DB, c.req.raw)
  if (!auth) return c.json({ error: 'Unauthorised.' }, 401)
  const data = await listDrafts(c.env.DB, { filter: 'all', limit: 250 })
  return c.json({
    exportedAt: new Date().toISOString(),
    service: 'inkspike',
    counts: data.counts,
    drafts: data.drafts,
  })
})

app.get('/api/drafts/:id', async (c) => {
  const auth = await resolveActor(c.env.DB, c.req.raw)
  if (!auth) return c.json({ error: 'Unauthorised.' }, 401)
  const draft = await getDraftById(c.env.DB, c.req.param('id'))
  if (!draft) return c.json({ error: 'Draft not found.' }, 404)
  return c.json(draft)
})

app.post('/api/drafts', async (c) => {
  const auth = await resolveActor(c.env.DB, c.req.raw)
  if (!auth) return c.json({ error: 'Unauthorised.' }, 401)

  const body = await c.req.json().catch(() => null)
  const parsed = createDraftBodySchema.safeParse(body)
  if (!parsed.success) {
    return c.json(
      {
        error: parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; '),
      },
      400,
    )
  }

  const created = await createDraft(c.env.DB, {
    ...parsed.data,
    createdBy: auth.actor,
  })
  return c.json(created, created.deduplicated ? 200 : 201)
})

app.patch('/api/drafts/:id', async (c) => {
  const auth = await resolveActor(c.env.DB, c.req.raw)
  if (!auth) return c.json({ error: 'Unauthorised.' }, 401)

  const body = await c.req.json().catch(() => null)
  const parsed = patchDraftBodySchema.safeParse(body)
  if (!parsed.success) {
    return c.json(
      {
        error: parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; '),
      },
      400,
    )
  }

  const updated = await updateDraft(c.env.DB, c.req.param('id'), parsed.data, auth.actor)
  if (!updated) return c.json({ error: 'Draft not found.' }, 404)
  return c.json(updated)
})

app.delete('/api/drafts/:id', async (c) => {
  const auth = await resolveActor(c.env.DB, c.req.raw)
  if (!auth) return c.json({ error: 'Unauthorised.' }, 401)

  const permanent = new URL(c.req.url).searchParams.get('permanent') === '1'
  const id = c.req.param('id')
  const ok = permanent
    ? await hardDeleteDraft(c.env.DB, id)
    : await softDeleteDraft(c.env.DB, id)
  if (!ok) return c.json({ error: 'Draft not found.' }, 404)
  return c.json({ deleted: true, id, permanent })
})

app.post('/api/drafts/:id/restore', async (c) => {
  const auth = await resolveActor(c.env.DB, c.req.raw)
  if (!auth) return c.json({ error: 'Unauthorised.' }, 401)

  const restored = await restoreDraft(c.env.DB, c.req.param('id'))
  if (!restored) return c.json({ error: 'Deleted draft not found.' }, 404)
  return c.json(restored)
})

// --- MCP Settings routes (session auth only) ---

app.get('/api/settings/mcp', async (c) => {
  const user = await getSessionUser(c.env.DB, c.req.raw)
  if (!user) return c.json({ error: 'Sign in required.' }, 401)

  const [tokenInfo, recentLogs, stats] = await Promise.all([
    getMcpTokenInfo(c.env.DB),
    getRecentMcpLogs(c.env.DB, 50),
    getMcpStats(c.env.DB),
  ])

  const origin = new URL(c.req.url).origin
  return c.json({
    endpointUrl: `${origin}/api/mcp`,
    token: tokenInfo.token,
    tokenUpdatedAt: tokenInfo.updatedAt,
    recentLogs,
    stats,
  })
})

app.post('/api/settings/mcp/rotate', async (c) => {
  const user = await getSessionUser(c.env.DB, c.req.raw)
  if (!user) return c.json({ error: 'Sign in required.' }, 401)

  const rotated = await rotateMcpToken(c.env.DB)
  return c.json({
    token: rotated.token,
    tokenUpdatedAt: rotated.updatedAt,
  })
})

// --- MCP Streamable HTTP Endpoint (/api/mcp) ---

app.get('/api/mcp', async (c) => {
  const accept = c.req.header('Accept') ?? ''
  if (accept.includes('text/event-stream')) {
    c.header('Allow', 'POST, OPTIONS')
    return c.text('SSE stream is not offered on this stateless MCP endpoint; use POST.', 405)
  }

  const valid = await verifyMcpBearer(c.env.DB, c.req.raw)
  if (!valid) {
    return c.json({ error: 'Valid Authorization: Bearer <token> required.' }, 401)
  }

  const origin = new URL(c.req.url).origin
  return c.json({
    name: 'inkspike',
    version: '1.0.0',
    transport: 'streamable-http',
    endpoint: `${origin}/api/mcp`,
    tools: MCP_TOOLS.map((t) => ({ name: t.name, description: t.description })),
    resources: MCP_RESOURCES,
  })
})

app.delete('/api/mcp', async (c) => {
  const valid = await verifyMcpBearer(c.env.DB, c.req.raw)
  if (!valid) {
    return c.json({ error: 'Valid Authorization: Bearer <token> required.' }, 401)
  }
  return c.body(null, 204)
})

app.post('/api/mcp', async (c) => {
  const valid = await verifyMcpBearer(c.env.DB, c.req.raw)
  if (!valid) {
    return c.json(
      {
        jsonrpc: '2.0',
        id: null,
        error: { code: -32001, message: 'Unauthorised: provide Authorization: Bearer <token>' },
      },
      401,
    )
  }

  const payload = await c.req.json().catch(() => null)
  if (payload === null) {
    return c.json(
      {
        jsonrpc: '2.0',
        id: null,
        error: { code: -32700, message: 'Parse error: invalid JSON body' },
      },
      400,
    )
  }

  if (Array.isArray(payload)) {
    const responses = []
    for (const item of payload) {
      const res = await handleJsonRpcMessage(c.env.DB, item)
      if (res) responses.push(res)
    }
    if (responses.length === 0) {
      return c.body(null, 202)
    }
    return c.json(responses)
  }

  const response = await handleJsonRpcMessage(c.env.DB, payload)
  if (!response) {
    return c.body(null, 202)
  }
  return c.json(response)
})

// Fallback to Cloudflare Static Assets (SPA)
app.all('*', (c) => c.env.ASSETS.fetch(c.req.raw))

export default app
