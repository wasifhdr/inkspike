#!/usr/bin/env node
/**
 * Seeds Inkspike with sample demo drafts using the live MCP Streamable HTTP
 * endpoint (JSON-RPC 2.0). Idempotent via deterministic sourceKey.
 *
 * Usage:
 *   node scripts/seed-via-mcp.mjs --url http://127.0.0.1:8787/api/mcp --token inks_...
 */

const args = process.argv.slice(2)
function getArg(flag, fallback) {
  const idx = args.indexOf(flag)
  if (idx !== -1 && args[idx + 1]) return args[idx + 1]
  return fallback
}

const url = getArg('--url', process.env.INKSPIKE_URL || 'http://127.0.0.1:8787/api/mcp')
const token = getArg('--token', process.env.INKSPIKE_MCP_TOKEN || '')

if (!token) {
  console.error('Missing --token or INKSPIKE_MCP_TOKEN')
  process.exit(1)
}

const SAMPLE_DRAFTS = [
  {
    sourceKey: 'demo:01-hooks-fail-open',
    title: 'Safety hooks that time out under CPU load fail open',
    agentBody: `Moved coding guardrails out of prompt docs into pre-tool hooks with a 5-second timeout. On an idle machine every hook finished in ~200ms.

Under heavy dependency installs, process startup slowed down just enough for the hooks to time out. Because the harness failed open on timeout, the blocked command ran anyway.

Fix: raise hook timeouts generously (costs 0ms when healthy) and match every shell tool, not just bash.`,
    sourceThreadId: 'demo-thread-001',
    sourceThreadTitle: 'Pre-tool guard timeout investigation',
    sourceThreadLink: 't3-thread://v2/demo-workspace/demo-thread-001',
    sourceMachine: 'workstation-01',
    sourceAgent: 'coding-agent',
    tags: ['hooks', 'guardrails', 'agents'],
  },
  {
    sourceKey: 'demo:02-verify-the-verifier',
    title: 'Always verify your verifier by reverting the fix once',
    agentBody: `Everyone gives coding agents a test loop, but almost nobody verifies the verifier.

If an agent writes a regression test for a bug fix, make it temporarily revert its own fix to prove the test actually turns red. Half of brittle tests pass for the wrong reason.`,
    sourceThreadId: 'demo-thread-002',
    sourceThreadTitle: 'Regression test verification check',
    sourceThreadLink: 't3-thread://v2/demo-workspace/demo-thread-002',
    sourceMachine: 'workstation-01',
    sourceAgent: 'coding-agent',
    tags: ['testing', 'verification', 'ci'],
  },
  {
    sourceKey: 'demo:03-fix-tools-not-prompts',
    title: 'Fix 10-line bugs in local scripts instead of documenting workarounds',
    agentBody: `Half of what teams call "agent memory" is just scar tissue documenting manual workarounds for tiny bugs in local CLI scripts.

Fixing the script takes 15 minutes once. Keeping the workaround in prompt instructions charges a context tax on every session forever.`,
    sourceThreadId: 'demo-thread-003',
    sourceThreadTitle: 'Local tooling cleanup notes',
    sourceThreadLink: 't3-thread://v2/demo-workspace/demo-thread-003',
    sourceMachine: 'workstation-01',
    sourceAgent: 'coding-agent',
    tags: ['tooling', 'dx', 'agents'],
  },
]

async function rpc(method, params, id) {
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ jsonrpc: '2.0', id, method, params }),
  })
  const text = await res.text()
  if (!res.ok) {
    throw new Error(`HTTP ${res.status}: ${text}`)
  }
  return JSON.parse(text)
}

async function main() {
  const init = await rpc(
    'initialize',
    {
      protocolVersion: '2025-03-26',
      capabilities: {},
      clientInfo: { name: 'inkspike-seeder', version: '1.0.0' },
    },
    1,
  )
  console.log('Initialized MCP:', init.result?.serverInfo?.name, init.result?.protocolVersion)

  const tools = await rpc('tools/list', {}, 2)
  console.log('Exposed MCP tools:', tools.result?.tools?.length ?? 0)

  const seeded = await rpc(
    'tools/call',
    {
      name: 'batch_create_drafts',
      arguments: { drafts: SAMPLE_DRAFTS },
    },
    3,
  )
  if (seeded.result?.isError) {
    console.error('Seed error:', seeded.result.content)
    process.exit(1)
  }
  const summary = seeded.result?.structuredContent
  console.log(
    `Seeded via MCP: created=${summary?.createdCount}, deduplicated=${summary?.deduplicatedCount}`,
  )
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
