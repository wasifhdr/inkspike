import type {
  Draft,
  DraftCounts,
  DraftListResponse,
  EditSnapshot,
  FeedbackSummary,
  FilterKind,
  McpLogEntry,
  Reaction,
  SortKind,
} from '../shared/types'
import { hashPassword, randomHex } from './crypto'
import type { Env } from './env'

interface DraftRow {
  id: string
  title: string
  agent_body: string
  user_body: string | null
  edit_history_json: string
  reaction: Reaction | null
  reaction_note: string
  posted_to_x: number
  posted_at: string | null
  source_thread_id: string
  source_thread_title: string
  source_thread_link: string
  source_machine: string
  source_agent: string
  source_key: string | null
  tags_json: string
  created_by: string
  created_at: string
  updated_at: string
  user_edited_at: string | null
  deleted_at: string | null
}

interface UserRow {
  id: string
  email: string
  password_hash: string
  password_salt: string
  created_at: string
  updated_at: string
}

export interface SourceSummary {
  sourceThreadId: string
  sourceThreadTitle: string
  sourceThreadLink: string
  sourceMachine: string
  draftCount: number
  latestCreatedAt: string
}

function parseJsonArray<T>(raw: string | null | undefined): T[] {
  if (!raw) return []
  try {
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? (parsed as T[]) : []
  } catch {
    return []
  }
}

function rowToDraft(row: DraftRow): Draft {
  return {
    id: row.id,
    title: row.title,
    agentBody: row.agent_body,
    userBody: row.user_body,
    editHistory: parseJsonArray<EditSnapshot>(row.edit_history_json),
    reaction: row.reaction,
    reactionNote: row.reaction_note ?? '',
    postedToX: Boolean(row.posted_to_x),
    postedAt: row.posted_at,
    sourceThreadId: row.source_thread_id ?? '',
    sourceThreadTitle: row.source_thread_title ?? '',
    sourceThreadLink: row.source_thread_link ?? '',
    sourceMachine: row.source_machine ?? '',
    sourceAgent: row.source_agent ?? '',
    sourceKey: row.source_key,
    tags: parseJsonArray<string>(row.tags_json),
    createdBy: row.created_by === 'user' ? 'user' : 'agent',
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    userEditedAt: row.user_edited_at,
  }
}

function normalizeTags(tags: string[] | undefined): string[] {
  if (!tags) return []
  const seen = new Set<string>()
  const out: string[] = []
  for (const raw of tags) {
    const clean = raw.trim().toLowerCase().replace(/^#+/, '').slice(0, 32)
    if (clean && !seen.has(clean)) {
      seen.add(clean)
      out.push(clean)
    }
    if (out.length >= 10) break
  }
  return out
}

export async function ensureBootstrapped(env: Env): Promise<void> {
  const now = new Date().toISOString()
  const existingUser = await env.DB.prepare('SELECT id FROM users LIMIT 1').first<{ id: string }>()
  if (!existingUser) {
    const email = (env.OWNER_EMAIL ?? 'admin@example.com').trim().toLowerCase()
    const password = (env.OWNER_PASSWORD ?? 'inkspike-local-dev').trim()
    const { hash, salt } = await hashPassword(password)
    await env.DB.prepare(
      `INSERT OR IGNORE INTO users (id, email, password_hash, password_salt, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
    )
      .bind('owner', email, hash, salt, now, now)
      .run()
  }

  const existingToken = await env.DB.prepare('SELECT value FROM settings WHERE key = ?')
    .bind('mcp_token')
    .first<{ value: string }>()
  if (!existingToken) {
    const initialToken = env.MCP_TOKEN?.trim() || `inks_${randomHex(24)}`
    await env.DB.prepare(
      `INSERT OR IGNORE INTO settings (key, value, updated_at) VALUES (?, ?, ?)`,
    )
      .bind('mcp_token', initialToken, now)
      .run()
  }
}

export async function getUserByEmail(db: D1Database, email: string): Promise<UserRow | null> {
  return db
    .prepare('SELECT * FROM users WHERE lower(email) = lower(?) LIMIT 1')
    .bind(email.trim())
    .first<UserRow>()
}

export async function getUserById(db: D1Database, id: string): Promise<UserRow | null> {
  return db.prepare('SELECT * FROM users WHERE id = ? LIMIT 1').bind(id).first<UserRow>()
}

export async function updateUserPassword(
  db: D1Database,
  userId: string,
  newPassword: string,
): Promise<void> {
  const { hash, salt } = await hashPassword(newPassword)
  const now = new Date().toISOString()
  await db
    .prepare('UPDATE users SET password_hash = ?, password_salt = ?, updated_at = ? WHERE id = ?')
    .bind(hash, salt, now, userId)
    .run()
}

export async function getMcpTokenInfo(
  db: D1Database,
): Promise<{ token: string; updatedAt: string }> {
  const row = await db
    .prepare('SELECT value, updated_at FROM settings WHERE key = ? LIMIT 1')
    .bind('mcp_token')
    .first<{ value: string; updated_at: string }>()
  if (row) {
    return { token: row.value, updatedAt: row.updated_at }
  }
  const now = new Date().toISOString()
  const fresh = `inks_${randomHex(24)}`
  await db
    .prepare('INSERT OR REPLACE INTO settings (key, value, updated_at) VALUES (?, ?, ?)')
    .bind('mcp_token', fresh, now)
    .run()
  return { token: fresh, updatedAt: now }
}

export async function rotateMcpToken(
  db: D1Database,
): Promise<{ token: string; updatedAt: string }> {
  const now = new Date().toISOString()
  const fresh = `inks_${randomHex(24)}`
  await db
    .prepare('INSERT OR REPLACE INTO settings (key, value, updated_at) VALUES (?, ?, ?)')
    .bind('mcp_token', fresh, now)
    .run()
  return { token: fresh, updatedAt: now }
}

export async function getDraftCounts(db: D1Database): Promise<DraftCounts> {
  const row = await db
    .prepare(
      `SELECT
         COUNT(*) AS all_count,
         COALESCE(SUM(CASE WHEN reaction IS NULL THEN 1 ELSE 0 END), 0) AS unrated_count,
         COALESCE(SUM(CASE WHEN reaction = 'super_like' THEN 1 ELSE 0 END), 0) AS super_like_count,
         COALESCE(SUM(CASE WHEN reaction = 'like' THEN 1 ELSE 0 END), 0) AS like_count,
         COALESCE(SUM(CASE WHEN reaction = 'dislike' THEN 1 ELSE 0 END), 0) AS dislike_count,
         COALESCE(SUM(CASE WHEN user_body IS NOT NULL THEN 1 ELSE 0 END), 0) AS edited_count,
         COALESCE(SUM(CASE WHEN posted_to_x = 1 THEN 1 ELSE 0 END), 0) AS posted_count
       FROM drafts
       WHERE deleted_at IS NULL`,
    )
    .first<{
      all_count: number
      unrated_count: number
      super_like_count: number
      like_count: number
      dislike_count: number
      edited_count: number
      posted_count: number
    }>()

  return {
    all: Number(row?.all_count ?? 0),
    unrated: Number(row?.unrated_count ?? 0),
    superLike: Number(row?.super_like_count ?? 0),
    like: Number(row?.like_count ?? 0),
    dislike: Number(row?.dislike_count ?? 0),
    edited: Number(row?.edited_count ?? 0),
    posted: Number(row?.posted_count ?? 0),
  }
}

export interface ListDraftsOptions {
  filter?: FilterKind
  query?: string
  tag?: string
  sort?: SortKind
  limit?: number
  offset?: number
}

export async function listDrafts(
  db: D1Database,
  opts: ListDraftsOptions = {},
): Promise<DraftListResponse> {
  const filter: FilterKind = opts.filter ?? 'all'
  const sort: SortKind = opts.sort ?? 'newest'
  const limit = Math.min(Math.max(opts.limit ?? 100, 1), 250)
  const offset = Math.max(opts.offset ?? 0, 0)

  const where: string[] = ['deleted_at IS NULL']
  const bindings: unknown[] = []

  switch (filter) {
    case 'unrated':
      where.push('reaction IS NULL')
      break
    case 'super_like':
      where.push("reaction = 'super_like'")
      break
    case 'like':
      where.push("reaction = 'like'")
      break
    case 'dislike':
      where.push("reaction = 'dislike'")
      break
    case 'edited':
      where.push('user_body IS NOT NULL')
      break
    case 'posted':
      where.push('posted_to_x = 1')
      break
    case 'all':
    default:
      break
  }

  const trimmedQuery = opts.query?.trim()
  if (trimmedQuery) {
    const likeTerm = `%${trimmedQuery}%`
    where.push(
      `(title LIKE ? OR agent_body LIKE ? OR COALESCE(user_body, '') LIKE ? OR source_thread_title LIKE ? OR reaction_note LIKE ? OR tags_json LIKE ? OR source_machine LIKE ? OR source_agent LIKE ?)`,
    )
    bindings.push(
      likeTerm,
      likeTerm,
      likeTerm,
      likeTerm,
      likeTerm,
      likeTerm,
      likeTerm,
      likeTerm,
    )
  }

  const trimmedTag = opts.tag?.trim().toLowerCase().replace(/^#+/, '')
  if (trimmedTag) {
    where.push('tags_json LIKE ?')
    bindings.push(`%"${trimmedTag}"%`)
  }

  const orderBy =
    sort === 'super_first'
      ? `CASE reaction WHEN 'super_like' THEN 0 WHEN 'like' THEN 1 WHEN NULL THEN 2 ELSE 3 END ASC, created_at DESC`
      : sort === 'updated'
        ? 'updated_at DESC'
        : 'created_at DESC'

  const whereSql = where.join(' AND ')

  const [rowsResult, totalRow, counts] = await Promise.all([
    db
      .prepare(
        `SELECT * FROM drafts WHERE ${whereSql} ORDER BY ${orderBy} LIMIT ? OFFSET ?`,
      )
      .bind(...bindings, limit, offset)
      .all<DraftRow>(),
    db
      .prepare(`SELECT COUNT(*) AS cnt FROM drafts WHERE ${whereSql}`)
      .bind(...bindings)
      .first<{ cnt: number }>(),
    getDraftCounts(db),
  ])

  return {
    drafts: (rowsResult.results ?? []).map(rowToDraft),
    counts,
    total: Number(totalRow?.cnt ?? 0),
  }
}

export async function getDraftById(
  db: D1Database,
  id: string,
  includeDeleted = false,
): Promise<Draft | null> {
  const sql = includeDeleted
    ? 'SELECT * FROM drafts WHERE id = ? LIMIT 1'
    : 'SELECT * FROM drafts WHERE id = ? AND deleted_at IS NULL LIMIT 1'
  const row = await db.prepare(sql).bind(id).first<DraftRow>()
  return row ? rowToDraft(row) : null
}

export interface CreateDraftInput {
  title: string
  agentBody: string
  userBody?: string | null
  sourceThreadId?: string
  sourceThreadTitle?: string
  sourceThreadLink?: string
  sourceMachine?: string
  sourceAgent?: string
  sourceKey?: string | null
  tags?: string[]
  createdBy?: 'agent' | 'user'
  reaction?: Reaction | null
  reactionNote?: string
}

export async function createDraft(
  db: D1Database,
  input: CreateDraftInput,
): Promise<{ draft: Draft; deduplicated: boolean }> {
  const sourceKey = input.sourceKey?.trim() || null
  if (sourceKey) {
    const existing = await db
      .prepare('SELECT * FROM drafts WHERE source_key = ? AND deleted_at IS NULL LIMIT 1')
      .bind(sourceKey)
      .first<DraftRow>()
    if (existing) {
      return { draft: rowToDraft(existing), deduplicated: true }
    }
  }

  const id = `drf_${randomHex(6)}`
  const now = new Date().toISOString()
  const tags = normalizeTags(input.tags)
  const userBody = input.userBody !== undefined ? input.userBody : null
  const userEditedAt = userBody !== null ? now : null

  await db
    .prepare(
      `INSERT INTO drafts (
        id, title, agent_body, user_body, edit_history_json,
        reaction, reaction_note, posted_to_x, posted_at,
        source_thread_id, source_thread_title, source_thread_link,
        source_machine, source_agent, source_key, tags_json,
        created_by, created_at, updated_at, user_edited_at, deleted_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, 0, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL)`,
    )
    .bind(
      id,
      input.title.trim(),
      input.agentBody.trim(),
      userBody,
      '[]',
      input.reaction ?? null,
      input.reactionNote?.trim() ?? '',
      input.sourceThreadId?.trim() ?? '',
      input.sourceThreadTitle?.trim() ?? '',
      input.sourceThreadLink?.trim() ?? '',
      input.sourceMachine?.trim() ?? '',
      input.sourceAgent?.trim() ?? '',
      sourceKey,
      JSON.stringify(tags),
      input.createdBy === 'user' ? 'user' : 'agent',
      now,
      now,
      userEditedAt,
    )
    .run()

  const created = await getDraftById(db, id)
  if (!created) {
    throw new Error('Failed to load newly created draft')
  }
  return { draft: created, deduplicated: false }
}

export interface UpdateDraftInput {
  title?: string
  agentBody?: string
  userBody?: string | null
  reaction?: Reaction | null
  reactionNote?: string
  postedToX?: boolean
  sourceThreadId?: string
  sourceThreadTitle?: string
  sourceThreadLink?: string
  sourceMachine?: string
  sourceAgent?: string
  tags?: string[]
}

export async function updateDraft(
  db: D1Database,
  id: string,
  patch: UpdateDraftInput,
  actor: 'user' | 'agent',
): Promise<Draft | null> {
  const existing = await db
    .prepare('SELECT * FROM drafts WHERE id = ? AND deleted_at IS NULL LIMIT 1')
    .bind(id)
    .first<DraftRow>()
  if (!existing) return null

  const now = new Date().toISOString()

  let title = existing.title
  if (patch.title !== undefined) {
    title = patch.title.trim()
  }

  // User edits NEVER overwrite the original agent draft.
  // Agents may refine agentBody via MCP while leaving userBody untouched beside it.
  let agentBody = existing.agent_body
  if (actor === 'agent' && patch.agentBody !== undefined) {
    agentBody = patch.agentBody.trim()
  }

  let userBody = existing.user_body
  let userEditedAt = existing.user_edited_at
  const history = parseJsonArray<EditSnapshot>(existing.edit_history_json)

  if (patch.userBody !== undefined) {
    if (patch.userBody === null) {
      if (existing.user_body !== null) {
        history.unshift({
          body: existing.user_body,
          savedAt: existing.user_edited_at ?? existing.updated_at,
        })
      }
      userBody = null
      userEditedAt = null
    } else {
      const nextBody = patch.userBody
      if (existing.user_body !== null && existing.user_body !== nextBody) {
        history.unshift({
          body: existing.user_body,
          savedAt: existing.user_edited_at ?? existing.updated_at,
        })
      }
      userBody = nextBody
      userEditedAt = now
    }
  }

  const trimmedHistory = history.slice(0, 20)

  const reaction = patch.reaction !== undefined ? patch.reaction : existing.reaction
  const reactionNote =
    patch.reactionNote !== undefined ? patch.reactionNote.trim() : existing.reaction_note

  let postedToX = existing.posted_to_x
  let postedAt = existing.posted_at
  if (patch.postedToX !== undefined) {
    postedToX = patch.postedToX ? 1 : 0
    postedAt = patch.postedToX ? existing.posted_at ?? now : null
  }

  const sourceThreadId =
    patch.sourceThreadId !== undefined ? patch.sourceThreadId.trim() : existing.source_thread_id
  const sourceThreadTitle =
    patch.sourceThreadTitle !== undefined
      ? patch.sourceThreadTitle.trim()
      : existing.source_thread_title
  const sourceThreadLink =
    patch.sourceThreadLink !== undefined
      ? patch.sourceThreadLink.trim()
      : existing.source_thread_link
  const sourceMachine =
    patch.sourceMachine !== undefined ? patch.sourceMachine.trim() : existing.source_machine
  const sourceAgent =
    patch.sourceAgent !== undefined ? patch.sourceAgent.trim() : existing.source_agent
  const tagsJson =
    patch.tags !== undefined ? JSON.stringify(normalizeTags(patch.tags)) : existing.tags_json

  await db
    .prepare(
      `UPDATE drafts SET
        title = ?,
        agent_body = ?,
        user_body = ?,
        edit_history_json = ?,
        reaction = ?,
        reaction_note = ?,
        posted_to_x = ?,
        posted_at = ?,
        source_thread_id = ?,
        source_thread_title = ?,
        source_thread_link = ?,
        source_machine = ?,
        source_agent = ?,
        tags_json = ?,
        updated_at = ?,
        user_edited_at = ?
      WHERE id = ? AND deleted_at IS NULL`,
    )
    .bind(
      title,
      agentBody,
      userBody,
      JSON.stringify(trimmedHistory),
      reaction,
      reactionNote,
      postedToX,
      postedAt,
      sourceThreadId,
      sourceThreadTitle,
      sourceThreadLink,
      sourceMachine,
      sourceAgent,
      tagsJson,
      now,
      userEditedAt,
      id,
    )
    .run()

  return getDraftById(db, id)
}

export async function softDeleteDraft(db: D1Database, id: string): Promise<boolean> {
  const now = new Date().toISOString()
  const res = await db
    .prepare('UPDATE drafts SET deleted_at = ?, updated_at = ? WHERE id = ? AND deleted_at IS NULL')
    .bind(now, now, id)
    .run()
  return (res.meta.changes ?? 0) > 0
}

export async function restoreDraft(db: D1Database, id: string): Promise<Draft | null> {
  const now = new Date().toISOString()
  const res = await db
    .prepare(
      'UPDATE drafts SET deleted_at = NULL, updated_at = ? WHERE id = ? AND deleted_at IS NOT NULL',
    )
    .bind(now, id)
    .run()
  if ((res.meta.changes ?? 0) === 0) return null
  return getDraftById(db, id)
}

export async function hardDeleteDraft(db: D1Database, id: string): Promise<boolean> {
  const res = await db.prepare('DELETE FROM drafts WHERE id = ?').bind(id).run()
  return (res.meta.changes ?? 0) > 0
}

export async function getFeedbackSummary(db: D1Database): Promise<FeedbackSummary> {
  const [counts, superLikedRes, editedRes, dislikedRes] = await Promise.all([
    getDraftCounts(db),
    db
      .prepare(
        `SELECT * FROM drafts
         WHERE deleted_at IS NULL AND reaction = 'super_like'
         ORDER BY updated_at DESC LIMIT 15`,
      )
      .all<DraftRow>(),
    db
      .prepare(
        `SELECT * FROM drafts
         WHERE deleted_at IS NULL AND user_body IS NOT NULL
         ORDER BY user_edited_at DESC LIMIT 15`,
      )
      .all<DraftRow>(),
    db
      .prepare(
        `SELECT * FROM drafts
         WHERE deleted_at IS NULL AND reaction = 'dislike'
         ORDER BY updated_at DESC LIMIT 15`,
      )
      .all<DraftRow>(),
  ])

  return {
    counts,
    superLiked: (superLikedRes.results ?? []).map((row) => ({
      id: row.id,
      title: row.title,
      finalBody: row.user_body ?? row.agent_body,
      wasEdited: row.user_body !== null,
      reactionNote: row.reaction_note ?? '',
      sourceThreadTitle: row.source_thread_title ?? '',
    })),
    humanRewritePairs: (editedRes.results ?? []).map((row) => ({
      id: row.id,
      title: row.title,
      reaction: row.reaction,
      agentBody: row.agent_body,
      userBody: row.user_body ?? '',
      reactionNote: row.reaction_note ?? '',
    })),
    disliked: (dislikedRes.results ?? []).map((row) => ({
      id: row.id,
      title: row.title,
      agentBody: row.agent_body,
      reactionNote: row.reaction_note ?? '',
    })),
  }
}

export async function listSources(db: D1Database): Promise<SourceSummary[]> {
  const res = await db
    .prepare(
      `SELECT
         source_thread_id,
         MAX(source_thread_title) AS source_thread_title,
         MAX(source_thread_link) AS source_thread_link,
         MAX(source_machine) AS source_machine,
         COUNT(*) AS draft_count,
         MAX(created_at) AS latest_created_at
       FROM drafts
       WHERE deleted_at IS NULL AND (source_thread_id != '' OR source_thread_link != '')
       GROUP BY source_thread_id, source_thread_link
       ORDER BY latest_created_at DESC`,
    )
    .all<{
      source_thread_id: string
      source_thread_title: string
      source_thread_link: string
      source_machine: string
      draft_count: number
      latest_created_at: string
    }>()

  return (res.results ?? []).map((r) => ({
    sourceThreadId: r.source_thread_id ?? '',
    sourceThreadTitle: r.source_thread_title ?? '',
    sourceThreadLink: r.source_thread_link ?? '',
    sourceMachine: r.source_machine ?? '',
    draftCount: Number(r.draft_count ?? 0),
    latestCreatedAt: r.latest_created_at,
  }))
}

export async function logMcpCall(
  db: D1Database,
  entry: {
    method: string
    toolName?: string
    status: 'ok' | 'error'
    summary: string
    durationMs: number
  },
): Promise<void> {
  const id = `mcp_${randomHex(6)}`
  const now = new Date().toISOString()
  await db
    .prepare(
      `INSERT INTO mcp_logs (id, method, tool_name, status, summary, duration_ms, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(
      id,
      entry.method,
      entry.toolName ?? '',
      entry.status,
      entry.summary.slice(0, 240),
      Math.max(0, Math.round(entry.durationMs)),
      now,
    )
    .run()
}

export async function getRecentMcpLogs(db: D1Database, limit = 40): Promise<McpLogEntry[]> {
  const res = await db
    .prepare('SELECT * FROM mcp_logs ORDER BY created_at DESC LIMIT ?')
    .bind(limit)
    .all<{
      id: string
      method: string
      tool_name: string
      status: 'ok' | 'error'
      summary: string
      duration_ms: number
      created_at: string
    }>()

  return (res.results ?? []).map((row) => ({
    id: row.id,
    method: row.method,
    toolName: row.tool_name,
    status: row.status === 'error' ? 'error' : 'ok',
    summary: row.summary,
    durationMs: Number(row.duration_ms ?? 0),
    createdAt: row.created_at,
  }))
}

export async function getMcpStats(
  db: D1Database,
): Promise<{ totalCalls: number; errorCalls: number; lastCallAt: string | null }> {
  const row = await db
    .prepare(
      `SELECT
         COUNT(*) AS total_calls,
         COALESCE(SUM(CASE WHEN status = 'error' THEN 1 ELSE 0 END), 0) AS error_calls,
         MAX(created_at) AS last_call_at
       FROM mcp_logs`,
    )
    .first<{
      total_calls: number
      error_calls: number
      last_call_at: string | null
    }>()

  return {
    totalCalls: Number(row?.total_calls ?? 0),
    errorCalls: Number(row?.error_calls ?? 0),
    lastCallAt: row?.last_call_at ?? null,
  }
}
