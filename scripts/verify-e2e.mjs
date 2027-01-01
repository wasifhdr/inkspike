#!/usr/bin/env node
/**
 * Full end-to-end verification against a live Inkspike server (local or remote).
 * Exercises auth, session cookies, MCP Streamable HTTP JSON-RPC 2.0, idempotency,
 * side-by-side user edits preserving agent originals, reactions, delete+restore,
 * MCP resources, and MCP activity logging.
 */
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import path from 'node:path'

const BASE = process.argv[2] || 'http://127.0.0.1:8787'
const EMAIL = process.env.OWNER_EMAIL || 'admin@example.com'
const PASSWORD = process.env.OWNER_PASSWORD || 'inkspike-local-dev'

async function jsonFetch(urlPath, opts = {}) {
  const res = await fetch(`${BASE}${urlPath}`, opts)
  const text = await res.text()
  let body = null
  try {
    body = text ? JSON.parse(text) : null
  } catch {
    body = text
  }
  return { status: res.status, headers: res.headers, body }
}

async function mcpRpc(token, method, params, id = 1) {
  return jsonFetch('/api/mcp', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ jsonrpc: '2.0', id, method, params }),
  })
}

async function main() {
  console.log(`Verifying Inkspike end-to-end at ${BASE}`)

  // 1. Health + HTML shell
  const health = await jsonFetch('/api/health')
  assert.equal(health.status, 200)
  assert.equal(health.body.ok, true)

  const rootRes = await fetch(`${BASE}/`)
  assert.equal(rootRes.status, 200)
  const html = await rootRes.text()
  assert.ok(html.includes('Inkspike'), 'SPA HTML includes Inkspike title')

  // 2. Auth barriers
  const unauthDrafts = await jsonFetch('/api/drafts')
  assert.equal(unauthDrafts.status, 401)
  const unauthMcp = await jsonFetch('/api/mcp', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'ping' }),
  })
  assert.equal(unauthMcp.status, 401)

  // 3. Bad login rejected
  const badLogin = await jsonFetch('/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: EMAIL, password: 'wrong-password' }),
  })
  assert.equal(badLogin.status, 401)

  // 4. Good login sets HttpOnly cookie
  const login = await jsonFetch('/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: EMAIL, password: PASSWORD }),
  })
  assert.equal(login.status, 200)
  const setCookie = login.headers.get('set-cookie')
  assert.ok(setCookie && setCookie.includes('inkspike_session='), 'Session cookie set')
  const cookieHeader = setCookie.split(';')[0]

  const me = await jsonFetch('/api/auth/me', { headers: { Cookie: cookieHeader } })
  assert.equal(me.status, 200)
  assert.equal(me.body.user.email, EMAIL)

  // 5. Fetch MCP token from settings
  const mcpSettings = await jsonFetch('/api/settings/mcp', { headers: { Cookie: cookieHeader } })
  assert.equal(mcpSettings.status, 200)
  const mcpToken = mcpSettings.body.token
  assert.ok(mcpToken.startsWith('inks_'), 'MCP token starts with inks_')

  // 6. Seed demo drafts via MCP twice (verify idempotent deduplication)
  const seederPath = path.resolve('scripts', 'seed-via-mcp.mjs')
  const seedRun1 = execFileSync(
    process.execPath,
    [seederPath, '--url', `${BASE}/api/mcp`, '--token', mcpToken],
    { encoding: 'utf8' },
  )
  console.log('Seed run 1:', seedRun1.trim().replace(/\n/g, ' | '))

  const seedRun2 = execFileSync(
    process.execPath,
    [seederPath, '--url', `${BASE}/api/mcp`, '--token', mcpToken],
    { encoding: 'utf8' },
  )
  console.log('Seed run 2:', seedRun2.trim().replace(/\n/g, ' | '))
  assert.ok(seedRun2.includes('created=0, deduplicated=3'), 'Second seed deduplicates all 3')

  // 7. Verify drafts list & counts
  const listRes = await jsonFetch('/api/drafts', { headers: { Cookie: cookieHeader } })
  assert.equal(listRes.status, 200)
  assert.equal(listRes.body.counts.all, 3)
  assert.ok(listRes.body.drafts[0].sourceThreadLink.startsWith('t3-thread://'))

  const d1 = listRes.body.drafts.find((d) => d.sourceKey === 'demo:01-hooks-fail-open')
  const d2 = listRes.body.drafts.find((d) => d.sourceKey === 'demo:02-verify-the-verifier')
  const d3 = listRes.body.drafts.find((d) => d.sourceKey === 'demo:03-fix-tools-not-prompts')
  assert.ok(d1 && d2 && d3)

  // 8. User reactions + side-by-side edit preserving agentBody
  const originalAgentBody = d1.agentBody
  const editV1 = `${originalAgentBody}\n\n(Edited v1 in my own voice.)`
  const editV2 = `${originalAgentBody}\n\n(Tightened v2 in my own voice.)`

  const patched1 = await jsonFetch(`/api/drafts/${d1.id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', Cookie: cookieHeader },
    body: JSON.stringify({
      reaction: 'super_like',
      reactionNote: 'Sharp mechanical invariant; keep this tone.',
      userBody: editV1,
    }),
  })
  assert.equal(patched1.status, 200)
  assert.equal(patched1.body.agentBody, originalAgentBody, 'Agent original preserved')
  assert.equal(patched1.body.userBody, editV1)

  const patched2 = await jsonFetch(`/api/drafts/${d1.id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', Cookie: cookieHeader },
    body: JSON.stringify({ userBody: editV2 }),
  })
  assert.equal(patched2.status, 200)
  assert.equal(patched2.body.agentBody, originalAgentBody)
  assert.equal(patched2.body.editHistory.length, 1, 'Previous edit captured in editHistory')

  await jsonFetch(`/api/drafts/${d2.id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', Cookie: cookieHeader },
    body: JSON.stringify({ reaction: 'like' }),
  })
  await jsonFetch(`/api/drafts/${d3.id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', Cookie: cookieHeader },
    body: JSON.stringify({ reaction: 'dislike', reactionNote: 'Too long for single post' }),
  })

  // 9. Soft delete + restore
  const delRes = await jsonFetch(`/api/drafts/${d3.id}`, {
    method: 'DELETE',
    headers: { Cookie: cookieHeader },
  })
  assert.equal(delRes.status, 200)
  const afterDel = await jsonFetch('/api/drafts', { headers: { Cookie: cookieHeader } })
  assert.equal(afterDel.body.counts.all, 2)

  const restoreRes = await jsonFetch(`/api/drafts/${d3.id}/restore`, {
    method: 'POST',
    headers: { Cookie: cookieHeader },
  })
  assert.equal(restoreRes.status, 200)
  const afterRestore = await jsonFetch('/api/drafts', { headers: { Cookie: cookieHeader } })
  assert.equal(afterRestore.body.counts.all, 3)

  // 10. MCP feedback summary, list_sources, update_draft (must preserve userBody), resources/read
  const fb = await mcpRpc(mcpToken, 'tools/call', { name: 'get_feedback_summary', arguments: {} }, 10)
  assert.equal(fb.status, 200)
  const fbData = fb.body.result.structuredContent
  assert.equal(fbData.superLiked.length, 1)
  assert.equal(fbData.superLiked[0].wasEdited, true)
  assert.equal(fbData.humanRewritePairs.length, 1)
  assert.equal(fbData.humanRewritePairs[0].agentBody, originalAgentBody)
  assert.equal(fbData.humanRewritePairs[0].userBody, editV2)
  assert.equal(fbData.disliked.length, 1)

  const sources = await mcpRpc(mcpToken, 'tools/call', { name: 'list_sources', arguments: {} }, 11)
  assert.equal(sources.status, 200)
  assert.ok(sources.body.result.structuredContent.total >= 3)

  const agentUpdate = await mcpRpc(
    mcpToken,
    'tools/call',
    { name: 'update_draft', arguments: { id: d1.id, tags: ['hooks', 'guardrails', 'safety'] } },
    12,
  )
  assert.equal(agentUpdate.status, 200)
  assert.equal(agentUpdate.body.result.structuredContent.userBody, editV2, 'MCP update preserves userBody')

  const resRead = await mcpRpc(
    mcpToken,
    'resources/read',
    { uri: 'inkspike://feedback/summary' },
    13,
  )
  assert.equal(resRead.status, 200)
  assert.ok(resRead.body.result.contents[0].text.includes('Sharp mechanical invariant'))

  // 11. Reset test mutations so local DB stays clean
  await jsonFetch(`/api/drafts/${d1.id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', Cookie: cookieHeader },
    body: JSON.stringify({ reaction: null, reactionNote: '', userBody: null, tags: ['hooks', 'guardrails', 'agents'] }),
  })
  await jsonFetch(`/api/drafts/${d2.id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', Cookie: cookieHeader },
    body: JSON.stringify({ reaction: null }),
  })
  await jsonFetch(`/api/drafts/${d3.id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', Cookie: cookieHeader },
    body: JSON.stringify({ reaction: null, reactionNote: '' }),
  })

  // 12. Check MCP logs populated
  const mcpAfter = await jsonFetch('/api/settings/mcp', { headers: { Cookie: cookieHeader } })
  assert.ok(mcpAfter.body.stats.totalCalls >= 7, 'MCP activity log recorded calls')
  assert.equal(mcpAfter.body.stats.errorCalls, 0, 'Zero MCP errors')

  console.log(
    `ALL E2E CHECKS PASSED! (3 demo drafts seeded via MCP, ${mcpAfter.body.stats.totalCalls} MCP calls logged, 0 errors)`,
  )
}

main().catch((err) => {
  console.error('E2E VERIFICATION FAILED:', err)
  process.exit(1)
})
