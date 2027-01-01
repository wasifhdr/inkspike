import {
  Check,
  Copy,
  Eye,
  EyeOff,
  RefreshCw,
  RotateCcw,
  Terminal,
} from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import type { McpSettingsResponse } from '../../shared/types'
import { api, ApiError } from '../lib/api'
import { formatExactDate, formatRelativeAge } from '../lib/date'
import {
  Badge,
  Button,
  Card,
  cn,
  CodeBlock,
  Modal,
  Spinner,
} from '../components/ui'

type ClientSnippetTab = 't3' | 'claude' | 'cursor' | 'curl'

const TOOL_CATALOG = [
  {
    name: 'get_feedback_summary',
    kind: 'Read',
    purpose: 'Returns super-liked drafts, side-by-side agent vs human rewrites, and disliked drafts with notes so agents match your voice.',
  },
  {
    name: 'list_sources',
    kind: 'Read',
    purpose: 'Lists T3 threads already mined into Inkspike so scheduled tasks never repeat the same thread.',
  },
  {
    name: 'list_drafts',
    kind: 'Read',
    purpose: 'Lists drafts filtered by reaction, edited/posted status, search query, tag, and sort order.',
  },
  {
    name: 'get_draft',
    kind: 'Read',
    purpose: 'Fetches one draft by ID including both agentBody and your saved userBody edit.',
  },
  {
    name: 'create_draft',
    kind: 'Write',
    purpose: 'Stores a new draft with thread reference metadata and optional sourceKey deduplication.',
  },
  {
    name: 'batch_create_drafts',
    kind: 'Write',
    purpose: 'Stores up to 25 drafts in a single call, automatically skipping duplicate sourceKeys.',
  },
  {
    name: 'update_draft',
    kind: 'Write',
    purpose: 'Updates tags, thread metadata, posted status, or agentBody without ever overwriting your userBody edit.',
  },
  {
    name: 'set_reaction',
    kind: 'Write',
    purpose: 'Sets or clears super_like, like, dislike, and optional feedback note on a draft.',
  },
  {
    name: 'delete_draft',
    kind: 'Delete',
    purpose: 'Soft-deletes a draft (recoverable from the desk) or permanently removes it when permanent=true.',
  },
] as const

export function McpPage({
  onToast,
}: {
  onToast: (t: { tone: 'success' | 'warning' | 'error'; title: string; detail?: string }) => void
}) {
  const [data, setData] = useState<McpSettingsResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [showToken, setShowToken] = useState(false)
  const [copiedKey, setCopiedKey] = useState<'url' | 'token' | null>(null)
  const [snippetTab, setSnippetTab] = useState<ClientSnippetTab>('t3')
  const [rotateOpen, setRotateOpen] = useState(false)
  const [rotating, setRotating] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const res = await api.mcp.getSettings()
      setData(res)
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not load MCP settings.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    load()
  }, [load])

  const copyValue = async (which: 'url' | 'token', value: string) => {
    try {
      await navigator.clipboard.writeText(value)
      setCopiedKey(which)
      window.setTimeout(() => setCopiedKey(null), 1800)
    } catch {
      onToast({ tone: 'error', title: 'Clipboard blocked', detail: 'Select and copy the value manually.' })
    }
  }

  const handleRotate = async () => {
    setRotating(true)
    try {
      const rotated = await api.mcp.rotateToken()
      setData((prev) =>
        prev
          ? { ...prev, token: rotated.token, tokenUpdatedAt: rotated.tokenUpdatedAt }
          : prev,
      )
      setShowToken(true)
      setRotateOpen(false)
      onToast({
        tone: 'success',
        title: 'MCP token rotated',
        detail: 'Update your connected agent configs with the new Bearer token.',
      })
    } catch (err) {
      onToast({
        tone: 'error',
        title: 'Rotation failed',
        detail: err instanceof ApiError ? err.message : 'Try again.',
      })
    } finally {
      setRotating(false)
    }
  }

  if (loading && !data) {
    return (
      <div className="flex items-center justify-center py-20">
        <Spinner className="size-7" />
      </div>
    )
  }

  if (error && !data) {
    return (
      <Card variant="quiet" className="py-10 text-center">
        <p className="text-base font-bold text-red-deep">{error}</p>
        <Button variant="default" size="sm" className="mt-4" onClick={load}>
          Retry
        </Button>
      </Card>
    )
  }

  if (!data) return null

  const tokenDisplay = showToken
    ? data.token
    : `${data.token.slice(0, 9)}${'•'.repeat(22)}${data.token.slice(-4)}`

  const snippetToken = showToken ? data.token : '<YOUR_INKSPIKE_MCP_TOKEN>'

  const snippets: Record<ClientSnippetTab, { label: string; code: string }> = {
    t3: {
      label: 'T3 Code MCP server config (Streamable HTTP)',
      code: JSON.stringify(
        {
          name: 'inkspike',
          server: {
            enabled: true,
            url: data.endpointUrl,
            headers: {
              Authorization: `Bearer ${snippetToken}`,
            },
          },
        },
        null,
        2,
      ),
    },
    claude: {
      label: 'Claude Code CLI',
      code: `claude mcp add --transport http inkspike "${data.endpointUrl}" --header "Authorization: Bearer ${snippetToken}"`,
    },
    cursor: {
      label: 'Cursor / Antigravity mcp.json',
      code: JSON.stringify(
        {
          mcpServers: {
            inkspike: {
              url: data.endpointUrl,
              headers: {
                Authorization: `Bearer ${snippetToken}`,
              },
            },
          },
        },
        null,
        2,
      ),
    },
    curl: {
      label: 'Test with curl (JSON-RPC 2.0)',
      code: `curl -sS -X POST "${data.endpointUrl}" \\
  -H "Content-Type: application/json" \\
  -H "Authorization: Bearer ${snippetToken}" \\
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"get_feedback_summary","arguments":{}}}'`,
    },
  }

  return (
    <div className="space-y-6">
      {/* Page header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-h1 text-ink">MCP &amp; Agents</h1>
          <p className="mt-1 text-sm text-ink/70">
            Connect coding agents over Streamable HTTP so they can save drafts, read your rewrites,
            and learn your voice.
          </p>
        </div>
        <Button variant="default" size="sm" onClick={load} disabled={loading}>
          <RefreshCw className={cn('size-4', loading && 'animate-spin')} />
          Refresh log
        </Button>
      </div>

      {/* Slim stats row */}
      <div className="flex flex-wrap items-center gap-2.5">
        <div className="inline-flex items-center gap-2 rounded-pill border border-sand bg-paper px-3.5 py-1.5 text-sm">
          <span className="size-2 rounded-pill bg-green" />
          <span className="font-bold text-ink">Streamable HTTP</span>
          <span className="font-mono text-xs text-ink/60">JSON-RPC 2.0</span>
        </div>
        <div className="inline-flex items-center gap-2 rounded-pill border border-sand bg-paper px-3.5 py-1.5 text-sm">
          <span className="text-ink/70">Total calls</span>
          <span className="font-mono font-bold tabular-nums text-ink">{data.stats.totalCalls}</span>
        </div>
        <div className="inline-flex items-center gap-2 rounded-pill border border-sand bg-paper px-3.5 py-1.5 text-sm">
          <span className="text-ink/70">Errors</span>
          <span
            className={cn(
              'font-mono font-bold tabular-nums',
              data.stats.errorCalls > 0 ? 'text-red-deep' : 'text-ink',
            )}
          >
            {data.stats.errorCalls}
          </span>
        </div>
        <div className="inline-flex items-center gap-2 rounded-pill border border-sand bg-paper px-3.5 py-1.5 text-sm">
          <span className="text-ink/70">Last agent call</span>
          <span className="font-mono text-xs tabular-nums text-ink">
            {data.stats.lastCallAt ? formatExactDate(data.stats.lastCallAt) : 'None yet'}
          </span>
        </div>
      </div>

      {/* Connection details */}
      <Card variant="standard" className="space-y-4">
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div>
            <p className="mb-1.5 text-label uppercase text-ink/70">MCP Endpoint URL</p>
            <div className="flex items-center gap-2">
              <code className="min-w-0 flex-1 truncate rounded-control border border-sand bg-cream px-3 py-2 font-mono text-[13px] text-ink">
                {data.endpointUrl}
              </code>
              <Button
                size="sm"
                variant="default"
                onClick={() => copyValue('url', data.endpointUrl)}
              >
                {copiedKey === 'url' ? (
                  <Check className="size-3.5 text-green-deep" />
                ) : (
                  <Copy className="size-3.5" />
                )}
                {copiedKey === 'url' ? 'Copied' : 'Copy'}
              </Button>
            </div>
          </div>

          <div>
            <div className="mb-1.5 flex items-center justify-between gap-2">
              <p className="text-label uppercase text-ink/70">Bearer Token</p>
              <span className="font-mono text-[11px] text-ink/60">
                Updated {formatExactDate(data.tokenUpdatedAt)}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <code className="min-w-0 flex-1 truncate rounded-control border border-sand bg-cream px-3 py-2 font-mono text-[13px] text-ink">
                {tokenDisplay}
              </code>
              <Button
                size="sm"
                variant="default"
                onClick={() => setShowToken((v) => !v)}
                aria-label={showToken ? 'Hide Bearer token' : 'Reveal Bearer token'}
              >
                {showToken ? <EyeOff className="size-3.5" /> : <Eye className="size-3.5" />}
                {showToken ? 'Hide' : 'Reveal'}
              </Button>
              <Button
                size="sm"
                variant="ink"
                onClick={() => copyValue('token', data.token)}
              >
                {copiedKey === 'token' ? (
                  <Check className="size-3.5 text-green-soft" />
                ) : (
                  <Copy className="size-3.5" />
                )}
                {copiedKey === 'token' ? 'Copied' : 'Copy'}
              </Button>
              <Button
                size="sm"
                variant="danger-ghost"
                onClick={() => setRotateOpen(true)}
              >
                <RotateCcw className="size-3.5" />
                Rotate
              </Button>
            </div>
          </div>
        </div>

        {/* Client snippets */}
        <div className="border-t border-sand pt-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: 't3', label: 'T3 Code' },
                  { id: 'claude', label: 'Claude Code' },
                  { id: 'cursor', label: 'Cursor / JSON' },
                  { id: 'curl', label: 'curl test' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setSnippetTab(tab.id)}
                  className={cn(
                    'cursor-pointer rounded-pill px-3 py-1 text-xs font-bold transition-colors duration-100',
                    'focus-visible:outline-[3px] focus-visible:outline-ink focus-visible:outline-offset-2',
                    snippetTab === tab.id
                      ? 'bg-ink text-paper'
                      : 'text-ink/70 hover:bg-cream hover:text-ink',
                  )}
                >
                  {tab.label}
                </button>
              ))}
            </div>
            {!showToken && (
              <button
                type="button"
                onClick={() => setShowToken(true)}
                className="cursor-pointer text-xs font-bold text-orange-deep underline hover:text-ink"
              >
                Reveal token to fill snippet
              </button>
            )}
          </div>
          <CodeBlock label={snippets[snippetTab].label} code={snippets[snippetTab].code} />
        </div>
      </Card>

      {/* Live MCP activity feed */}
      <section className="space-y-2.5">
        <div className="flex items-center justify-between">
          <h2 className="text-h2 text-ink">Recent MCP activity</h2>
          <span className="font-mono text-xs text-ink/60">
            Last {data.recentLogs.length} calls · Local time
          </span>
        </div>

        <div className="h-64 overflow-y-auto rounded-card border-2 border-ink bg-ink p-4 font-mono text-xs leading-relaxed text-cream/90">
          {data.recentLogs.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center gap-2 text-center text-cream/60">
              <Terminal className="size-5 text-gold" />
              <p>No MCP calls recorded yet.</p>
              <p className="text-[11px] text-cream/45">
                Run the curl snippet above or connect an agent to see live tool traffic here.
              </p>
            </div>
          ) : (
            <div className="space-y-1.5">
              {data.recentLogs.map((log) => (
                <div
                  key={log.id}
                  className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5 border-b border-cream/8 pb-1.5 last:border-0"
                >
                  <span className="shrink-0 tabular-nums text-cream/50" title={formatRelativeAge(log.createdAt)}>
                    {formatExactDate(log.createdAt)}
                  </span>
                  <span
                    className={cn(
                      'shrink-0 font-bold uppercase',
                      log.status === 'ok' ? 'text-green-soft' : 'text-red-soft',
                    )}
                  >
                    {log.status}
                  </span>
                  <span className="shrink-0 font-bold text-gold">
                    {log.toolName || log.method}
                  </span>
                  <span className="min-w-0 flex-1 text-cream/85">{log.summary}</span>
                  <span className="shrink-0 tabular-nums text-blue-soft">{log.durationMs}ms</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Tool catalog */}
      <section className="space-y-2.5">
        <div>
          <h2 className="text-h2 text-ink">Exposed MCP tools &amp; resources</h2>
          <p className="text-sm text-ink/70">
            Agents also have read access to three MCP resources:{' '}
            <code className="rounded-dot border border-sand bg-paper px-1.5 py-0.5 font-mono text-xs">
              inkspike://feedback/summary
            </code>
            ,{' '}
            <code className="rounded-dot border border-sand bg-paper px-1.5 py-0.5 font-mono text-xs">
              inkspike://drafts/super-liked
            </code>
            , and{' '}
            <code className="rounded-dot border border-sand bg-paper px-1.5 py-0.5 font-mono text-xs">
              inkspike://drafts/unrated
            </code>
            .
          </p>
        </div>

        <div className="overflow-x-auto rounded-card border border-sand bg-paper">
          <table className="w-full text-sm">
            <thead>
              <tr>
                <th className="border-b-2 border-ink px-4 py-2.5 text-left text-label uppercase text-ink/60">
                  Tool name
                </th>
                <th className="border-b-2 border-ink px-4 py-2.5 text-left text-label uppercase text-ink/60">
                  Action
                </th>
                <th className="border-b-2 border-ink px-4 py-2.5 text-left text-label uppercase text-ink/60">
                  Purpose
                </th>
              </tr>
            </thead>
            <tbody>
              {TOOL_CATALOG.map((tool) => (
                <tr key={tool.name} className="border-b border-sand last:border-0 hover:bg-cream/60">
                  <td className="whitespace-nowrap px-4 py-2.5 font-mono text-[13px] font-bold text-ink">
                    {tool.name}
                  </td>
                  <td className="whitespace-nowrap px-4 py-2.5">
                    <Badge
                      tone={
                        tool.kind === 'Read'
                          ? 'info'
                          : tool.kind === 'Write'
                            ? 'success'
                            : 'failed'
                      }
                    >
                      {tool.kind}
                    </Badge>
                  </td>
                  <td className="px-4 py-2.5 text-ink/80">{tool.purpose}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Rotate confirmation modal */}
      <Modal
        open={rotateOpen}
        onClose={() => setRotateOpen(false)}
        title="Rotate MCP Bearer token?"
        description="Existing agents using the old token will stop working immediately until updated."
      >
        <div className="mt-4 flex justify-end gap-2.5">
          <Button variant="default" onClick={() => setRotateOpen(false)} disabled={rotating}>
            Cancel
          </Button>
          <Button variant="danger" onClick={handleRotate} disabled={rotating}>
            {rotating && <Spinner className="size-4 border-paper/40 border-t-paper" />}
            Rotate token
          </Button>
        </div>
      </Modal>
    </div>
  )
}
