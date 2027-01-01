import type { Context } from 'hono'
import { randomHex, sha256Hex, timingSafeEqual } from './crypto'
import { getMcpTokenInfo } from './db'
import type { Env } from './env'

const SESSION_COOKIE = 'inkspike_session'
const SESSION_TTL_SECONDS = 60 * 60 * 24 * 30 // 30 days

export interface AuthUser {
  id: string
  email: string
}

function parseCookies(cookieHeader: string | null): Record<string, string> {
  if (!cookieHeader) return {}
  const out: Record<string, string> = {}
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=')
    if (idx === -1) continue
    const key = part.slice(0, idx).trim()
    const val = part.slice(idx + 1).trim()
    if (key) out[key] = decodeURIComponent(val)
  }
  return out
}

export async function createSession(db: D1Database, userId: string): Promise<string> {
  const token = randomHex(32)
  const tokenHash = await sha256Hex(token)
  const now = new Date()
  const expiresAt = new Date(now.getTime() + SESSION_TTL_SECONDS * 1000).toISOString()

  await db
    .prepare(
      'INSERT INTO sessions (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)',
    )
    .bind(tokenHash, userId, expiresAt, now.toISOString())
    .run()

  // Opportunistic cleanup of expired sessions
  await db.prepare('DELETE FROM sessions WHERE expires_at < ?').bind(now.toISOString()).run()

  return token
}

export async function getSessionUser(db: D1Database, req: Request): Promise<AuthUser | null> {
  const cookies = parseCookies(req.headers.get('Cookie'))
  const rawToken = cookies[SESSION_COOKIE]
  if (!rawToken) return null

  const tokenHash = await sha256Hex(rawToken)
  const now = new Date().toISOString()
  const row = await db
    .prepare(
      `SELECT u.id, u.email, s.expires_at
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ? LIMIT 1`,
    )
    .bind(tokenHash)
    .first<{ id: string; email: string; expires_at: string }>()

  if (!row) return null
  if (row.expires_at <= now) {
    await db.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(tokenHash).run()
    return null
  }
  return { id: row.id, email: row.email }
}

export async function deleteSession(db: D1Database, req: Request): Promise<void> {
  const cookies = parseCookies(req.headers.get('Cookie'))
  const rawToken = cookies[SESSION_COOKIE]
  if (!rawToken) return
  const tokenHash = await sha256Hex(rawToken)
  await db.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(tokenHash).run()
}

export function setSessionCookie(c: Context<{ Bindings: Env }>, token: string): void {
  const isHttps = new URL(c.req.url).protocol === 'https:'
  const parts = [
    `${SESSION_COOKIE}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${SESSION_TTL_SECONDS}`,
  ]
  if (isHttps) {
    parts.push('Secure')
  }
  c.header('Set-Cookie', parts.join('; '), { append: true })
}

export function clearSessionCookie(c: Context<{ Bindings: Env }>): void {
  const isHttps = new URL(c.req.url).protocol === 'https:'
  const parts = [
    `${SESSION_COOKIE}=`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    'Max-Age=0',
  ]
  if (isHttps) {
    parts.push('Secure')
  }
  c.header('Set-Cookie', parts.join('; '), { append: true })
}

export function extractBearerToken(req: Request): string | null {
  const auth = req.headers.get('Authorization')
  if (auth) {
    const match = auth.match(/^Bearer\s+(.+)$/i)
    if (match?.[1]) return match[1].trim()
  }
  const alt = req.headers.get('X-MCP-Token')
  if (alt?.trim()) return alt.trim()
  return null
}

export async function verifyMcpBearer(db: D1Database, req: Request): Promise<boolean> {
  const supplied = extractBearerToken(req)
  if (!supplied) return false
  const { token } = await getMcpTokenInfo(db)
  return timingSafeEqual(supplied, token)
}

export async function resolveActor(
  db: D1Database,
  req: Request,
): Promise<{ actor: 'user' | 'agent'; user: AuthUser | null } | null> {
  const sessionUser = await getSessionUser(db, req)
  if (sessionUser) {
    return { actor: 'user', user: sessionUser }
  }
  const validMcp = await verifyMcpBearer(db, req)
  if (validMcp) {
    return { actor: 'agent', user: null }
  }
  return null
}
