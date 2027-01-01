import { z } from 'zod'
import {
  createDraft,
  getDraftById,
  getFeedbackSummary,
  hardDeleteDraft,
  listDrafts,
  listSources,
  logMcpCall,
  softDeleteDraft,
  updateDraft,
} from './db'

const SUPPORTED_PROTOCOL_VERSIONS = ['2025-06-18', '2025-03-26', '2024-11-05'] as const

const SERVER_INFO = {
  name: 'inkspike',
  version: '1.0.0',
}

const SERVER_INSTRUCTIONS = [
  'Inkspike is a personal X (Twitter) draft desk for storing, triaging, and refining technical posts mined from AI coding threads.',
  'Before drafting new posts, call get_feedback_summary so you learn which drafts were super-liked, how the owner rewrote agent copy in their own voice, and which angles were disliked.',
  'Before mining a thread, call list_sources to avoid duplicating already-mined threads.',
  'Every draft created via create_draft or batch_create_drafts MUST strip all company, product, repository, and teammate names from title and agentBody, while keeping sourceThreadId, sourceThreadTitle, sourceThreadLink, sourceMachine, sourceAgent, and a deterministic sourceKey for idempotency.',
].join(' ')

const reactionEnum = z.enum(['super_like', 'like', 'dislike'])

const createDraftArgsSchema = z.object({
  title: z.string().min(1).max(160),
  agentBody: z.string().min(1).max(10_000),
  sourceThreadId: z.string().max(200).optional(),
  sourceThreadTitle: z.string().max(240).optional(),
  sourceThreadLink: z.string().max(600).optional(),
  sourceMachine: z.string().max(120).optional(),
  sourceAgent: z.string().max(120).optional(),
  sourceKey: z.string().max(200).optional(),
  tags: z.array(z.string().max(32)).max(10).optional(),
})

const batchCreateArgsSchema = z.object({
  drafts: z.array(createDraftArgsSchema).min(1).max(25),
})

const listDraftsArgsSchema = z.object({
  filter: z
    .enum(['all', 'unrated', 'super_like', 'like', 'dislike', 'edited', 'posted'])
    .optional(),
  query: z.string().max(160).optional(),
  tag: z.string().max(32).optional(),
  sort: z.enum(['newest', 'super_first', 'updated']).optional(),
  limit: z.number().int().min(1).max(100).optional(),
  offset: z.number().int().min(0).optional(),
})

const getDraftArgsSchema = z.object({
  id: z.string().min(1).max(64),
})

const updateDraftArgsSchema = z.object({
  id: z.string().min(1).max(64),
  title: z.string().min(1).max(160).optional(),
  agentBody: z.string().min(1).max(10_000).optional(),
  tags: z.array(z.string().max(32)).max(10).optional(),
  reaction: reactionEnum.nullable().optional(),
  reactionNote: z.string().max(500).optional(),
  postedToX: z.boolean().optional(),
  sourceThreadId: z.string().max(200).optional(),
  sourceThreadTitle: z.string().max(240).optional(),
  sourceThreadLink: z.string().max(600).optional(),
  sourceMachine: z.string().max(120).optional(),
  sourceAgent: z.string().max(120).optional(),
})

const setReactionArgsSchema = z.object({
  id: z.string().min(1).max(64),
  reaction: reactionEnum.nullable(),
  reactionNote: z.string().max(500).optional(),
})

const deleteDraftArgsSchema = z.object({
  id: z.string().min(1).max(64),
  permanent: z.boolean().optional(),
})

export const MCP_TOOLS = [
  {
    name: 'list_drafts',
    description:
      'List stored X post drafts with optional filter (unrated, super_like, like, dislike, edited, posted, all), keyword query, tag, and sort order. Returns drafts alongside server counts.',
    inputSchema: {
      type: 'object',
      properties: {
        filter: {
          type: 'string',
          enum: ['all', 'unrated', 'super_like', 'like', 'dislike', 'edited', 'posted'],
        },
        query: { type: 'string', description: 'Search text across title, body, thread title, tags' },
        tag: { type: 'string', description: 'Filter by a single tag' },
        sort: { type: 'string', enum: ['newest', 'super_first', 'updated'] },
        limit: { type: 'integer', minimum: 1, maximum: 100 },
        offset: { type: 'integer', minimum: 0 },
      },
    },
  },
  {
    name: 'get_draft',
    description:
      'Fetch a single draft by ID, including both the original agentBody and any userBody edit saved beside it, plus thread reference metadata and reaction note.',
    inputSchema: {
      type: 'object',
      required: ['id'],
      properties: {
        id: { type: 'string', description: 'Draft ID (e.g. drf_...)' },
      },
    },
  },
  {
    name: 'create_draft',
    description:
      'Save a new X post draft into Inkspike with its source thread reference. Pass a deterministic sourceKey to deduplicate scheduled runs safely.',
    inputSchema: {
      type: 'object',
      required: ['title', 'agentBody'],
      properties: {
        title: { type: 'string', description: 'Short punchy working title for the desk list' },
        agentBody: {
          type: 'string',
          description: 'Product-free X post draft text written by the agent',
        },
        sourceThreadId: { type: 'string', description: 'Source T3 thread ID' },
        sourceThreadTitle: { type: 'string', description: 'Human-readable source thread title' },
        sourceThreadLink: {
          type: 'string',
          description: 'Verbatim t3-thread:// link to the originating conversation',
        },
        sourceMachine: { type: 'string', description: 'Machine name (e.g. workstation-01)' },
        sourceAgent: { type: 'string', description: 'Agent or model that drafted it' },
        sourceKey: {
          type: 'string',
          description: 'Optional unique key for idempotent deduplication',
        },
        tags: {
          type: 'array',
          items: { type: 'string' },
          description: 'Up to 10 lowercase topic tags',
        },
      },
    },
  },
  {
    name: 'batch_create_drafts',
    description:
      'Create multiple drafts in a single call (up to 25). Automatically skips duplicates matching an existing sourceKey.',
    inputSchema: {
      type: 'object',
      required: ['drafts'],
      properties: {
        drafts: {
          type: 'array',
          minItems: 1,
          maxItems: 25,
          items: {
            type: 'object',
            required: ['title', 'agentBody'],
            properties: {
              title: { type: 'string' },
              agentBody: { type: 'string' },
              sourceThreadId: { type: 'string' },
              sourceThreadTitle: { type: 'string' },
              sourceThreadLink: { type: 'string' },
              sourceMachine: { type: 'string' },
              sourceAgent: { type: 'string' },
              sourceKey: { type: 'string' },
              tags: { type: 'array', items: { type: 'string' } },
            },
          },
        },
      },
    },
  },
  {
    name: 'update_draft',
    description:
      'Update metadata, tags, thread reference, posted status, or refine the agentBody of an existing draft. Never overwrites the owner userBody saved beside it.',
    inputSchema: {
      type: 'object',
      required: ['id'],
      properties: {
        id: { type: 'string' },
        title: { type: 'string' },
        agentBody: { type: 'string' },
        tags: { type: 'array', items: { type: 'string' } },
        reaction: { type: ['string', 'null'], enum: ['super_like', 'like', 'dislike', null] },
        reactionNote: { type: 'string' },
        postedToX: { type: 'boolean' },
        sourceThreadId: { type: 'string' },
        sourceThreadTitle: { type: 'string' },
        sourceThreadLink: { type: 'string' },
        sourceMachine: { type: 'string' },
        sourceAgent: { type: 'string' },
      },
    },
  },
  {
    name: 'set_reaction',
    description:
      'Set or clear the reaction (super_like, like, dislike, or null) and optional note on a draft.',
    inputSchema: {
      type: 'object',
      required: ['id', 'reaction'],
      properties: {
        id: { type: 'string' },
        reaction: { type: ['string', 'null'], enum: ['super_like', 'like', 'dislike', null] },
        reactionNote: { type: 'string' },
      },
    },
  },
  {
    name: 'delete_draft',
    description:
      'Soft-delete a draft by default (recoverable from the web UI) or permanently delete when permanent is true.',
    inputSchema: {
      type: 'object',
      required: ['id'],
      properties: {
        id: { type: 'string' },
        permanent: { type: 'boolean' },
      },
    },
  },
  {
    name: 'get_feedback_summary',
    description:
      'Return the owner preference signals: reaction counts, super-liked posts, side-by-side agentBody vs userBody human rewrites, and disliked drafts with notes. Call this before writing new drafts.',
    inputSchema: {
      type: 'object',
      properties: {},
    },
  },
  {
    name: 'list_sources',
    description:
      'List T3 threads already mined into drafts, with draft counts and timestamps, so scheduled runs avoid mining the same thread twice.',
    inputSchema: {
      type: 'object',
      properties: {},
    },
  },
] as const

export const MCP_RESOURCES = [
  {
    uri: 'inkspike://feedback/summary',
    name: 'Voice & Feedback Summary',
    description: 'Super-liked posts, side-by-side human rewrites, and disliked drafts with notes.',
    mimeType: 'application/json',
  },
  {
    uri: 'inkspike://drafts/super-liked',
    name: 'Super-Liked Drafts',
    description: 'Top-tier drafts approved by the owner.',
    mimeType: 'application/json',
  },
  {
    uri: 'inkspike://drafts/unrated',
    name: 'Unrated Inbox Drafts',
    description: 'Drafts waiting for triage on the desk.',
    mimeType: 'application/json',
  },
] as const

interface JsonRpcRequest {
  jsonrpc?: string
  id?: string | number | null
  method?: string
  params?: Record<string, unknown>
}

interface JsonRpcResponse {
  jsonrpc: '2.0'
  id: string | number | null
  result?: unknown
  error?: {
    code: number
    message: string
    data?: unknown
  }
}

function okResponse(id: string | number | null, result: unknown): JsonRpcResponse {
  return { jsonrpc: '2.0', id, result }
}

function errResponse(
  id: string | number | null,
  code: number,
  message: string,
  data?: unknown,
): JsonRpcResponse {
  return {
    jsonrpc: '2.0',
    id,
    error: data !== undefined ? { code, message, data } : { code, message },
  }
}

function toolResult(payload: unknown, isError = false) {
  return {
    content: [
      {
        type: 'text',
        text: typeof payload === 'string' ? payload : JSON.stringify(payload, null, 2),
      },
    ],
    ...(typeof payload === 'object' && payload !== null && !isError
      ? { structuredContent: payload }
      : {}),
    isError,
  }
}

async function executeTool(
  db: D1Database,
  name: string,
  rawArgs: unknown,
): Promise<{ result: ReturnType<typeof toolResult>; summary: string; ok: boolean }> {
  const args = rawArgs && typeof rawArgs === 'object' ? rawArgs : {}

  try {
    switch (name) {
      case 'list_drafts': {
        const parsed = listDraftsArgsSchema.parse(args)
        const data = await listDrafts(db, parsed)
        return {
          result: toolResult(data),
          summary: `Listed ${data.drafts.length} drafts (filter=${parsed.filter ?? 'all'})`,
          ok: true,
        }
      }
      case 'get_draft': {
        const { id } = getDraftArgsSchema.parse(args)
        const draft = await getDraftById(db, id)
        if (!draft) {
          return {
            result: toolResult(`Draft not found: ${id}`, true),
            summary: `Draft not found: ${id}`,
            ok: false,
          }
        }
        return {
          result: toolResult(draft),
          summary: `Fetched draft ${id}`,
          ok: true,
        }
      }
      case 'create_draft': {
        const parsed = createDraftArgsSchema.parse(args)
        const created = await createDraft(db, { ...parsed, createdBy: 'agent' })
        return {
          result: toolResult(created),
          summary: created.deduplicated
            ? `Deduplicated existing draft ${created.draft.id} (${created.draft.title})`
            : `Created draft ${created.draft.id} (${created.draft.title})`,
          ok: true,
        }
      }
      case 'batch_create_drafts': {
        const { drafts } = batchCreateArgsSchema.parse(args)
        const results = []
        let createdCount = 0
        let skippedCount = 0
        for (const item of drafts) {
          const out = await createDraft(db, { ...item, createdBy: 'agent' })
          results.push(out)
          if (out.deduplicated) skippedCount += 1
          else createdCount += 1
        }
        const payload = {
          createdCount,
          deduplicatedCount: skippedCount,
          items: results,
        }
        return {
          result: toolResult(payload),
          summary: `Batch created ${createdCount} drafts (${skippedCount} deduplicated)`,
          ok: true,
        }
      }
      case 'update_draft': {
        const parsed = updateDraftArgsSchema.parse(args)
        const { id, ...patch } = parsed
        const updated = await updateDraft(db, id, patch, 'agent')
        if (!updated) {
          return {
            result: toolResult(`Draft not found: ${id}`, true),
            summary: `Update failed; draft not found: ${id}`,
            ok: false,
          }
        }
        return {
          result: toolResult(updated),
          summary: `Updated draft ${id}`,
          ok: true,
        }
      }
      case 'set_reaction': {
        const { id, reaction, reactionNote } = setReactionArgsSchema.parse(args)
        const updated = await updateDraft(
          db,
          id,
          { reaction, ...(reactionNote !== undefined ? { reactionNote } : {}) },
          'agent',
        )
        if (!updated) {
          return {
            result: toolResult(`Draft not found: ${id}`, true),
            summary: `Reaction failed; draft not found: ${id}`,
            ok: false,
          }
        }
        return {
          result: toolResult(updated),
          summary: `Set reaction=${reaction ?? 'none'} on ${id}`,
          ok: true,
        }
      }
      case 'delete_draft': {
        const { id, permanent } = deleteDraftArgsSchema.parse(args)
        const ok = permanent ? await hardDeleteDraft(db, id) : await softDeleteDraft(db, id)
        if (!ok) {
          return {
            result: toolResult(`Draft not found: ${id}`, true),
            summary: `Delete failed; draft not found: ${id}`,
            ok: false,
          }
        }
        return {
          result: toolResult({ deleted: true, id, permanent: Boolean(permanent) }),
          summary: `${permanent ? 'Permanently deleted' : 'Soft-deleted'} draft ${id}`,
          ok: true,
        }
      }
      case 'get_feedback_summary': {
        const summary = await getFeedbackSummary(db)
        return {
          result: toolResult(summary),
          summary: `Read feedback summary (${summary.superLiked.length} super-liked, ${summary.humanRewritePairs.length} rewrites)`,
          ok: true,
        }
      }
      case 'list_sources': {
        const sources = await listSources(db)
        return {
          result: toolResult({ sources, total: sources.length }),
          summary: `Listed ${sources.length} mined source threads`,
          ok: true,
        }
      }
      default:
        return {
          result: toolResult(`Unknown tool: ${name}`, true),
          summary: `Unknown tool requested: ${name}`,
          ok: false,
        }
    }
  } catch (err) {
    const message =
      err instanceof z.ZodError
        ? `Invalid arguments: ${err.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}`
        : err instanceof Error
          ? err.message
          : 'Unexpected tool error'
    return {
      result: toolResult(message, true),
      summary: message,
      ok: false,
    }
  }
}

export async function handleJsonRpcMessage(
  db: D1Database,
  msg: JsonRpcRequest,
): Promise<JsonRpcResponse | null> {
  const started = Date.now()

  if (!msg || typeof msg !== 'object' || msg.jsonrpc !== '2.0' || typeof msg.method !== 'string') {
    return errResponse(msg?.id ?? null, -32600, 'Invalid JSON-RPC 2.0 request')
  }

  const isNotification = msg.id === undefined
  const id = msg.id ?? null

  if (msg.method === 'notifications/initialized' || msg.method === 'notifications/cancelled') {
    return null
  }

  if (msg.method === 'ping') {
    return isNotification ? null : okResponse(id, {})
  }

  if (msg.method === 'initialize') {
    const requestedVersion =
      typeof msg.params?.protocolVersion === 'string' ? msg.params.protocolVersion : ''
    const negotiated = (SUPPORTED_PROTOCOL_VERSIONS as readonly string[]).includes(requestedVersion)
      ? requestedVersion
      : SUPPORTED_PROTOCOL_VERSIONS[1]

    await logMcpCall(db, {
      method: 'initialize',
      status: 'ok',
      summary: `Client initialized (protocol ${negotiated})`,
      durationMs: Date.now() - started,
    })

    return okResponse(id, {
      protocolVersion: negotiated,
      capabilities: {
        tools: { listChanged: false },
        resources: { subscribe: false, listChanged: false },
      },
      serverInfo: SERVER_INFO,
      instructions: SERVER_INSTRUCTIONS,
    })
  }

  if (msg.method === 'tools/list') {
    return okResponse(id, { tools: MCP_TOOLS })
  }

  if (msg.method === 'tools/call') {
    const toolName = typeof msg.params?.name === 'string' ? msg.params.name : ''
    if (!toolName) {
      return errResponse(id, -32602, 'Missing tool name in params.name')
    }
    const { result, summary, ok } = await executeTool(db, toolName, msg.params?.arguments)
    await logMcpCall(db, {
      method: 'tools/call',
      toolName,
      status: ok ? 'ok' : 'error',
      summary,
      durationMs: Date.now() - started,
    })
    return okResponse(id, result)
  }

  if (msg.method === 'resources/list') {
    return okResponse(id, { resources: MCP_RESOURCES })
  }

  if (msg.method === 'resources/read') {
    const uri = typeof msg.params?.uri === 'string' ? msg.params.uri : ''
    if (uri === 'inkspike://feedback/summary') {
      const data = await getFeedbackSummary(db)
      await logMcpCall(db, {
        method: 'resources/read',
        toolName: uri,
        status: 'ok',
        summary: 'Read feedback summary resource',
        durationMs: Date.now() - started,
      })
      return okResponse(id, {
        contents: [{ uri, mimeType: 'application/json', text: JSON.stringify(data, null, 2) }],
      })
    }
    if (uri === 'inkspike://drafts/super-liked') {
      const data = await listDrafts(db, { filter: 'super_like', limit: 100 })
      await logMcpCall(db, {
        method: 'resources/read',
        toolName: uri,
        status: 'ok',
        summary: `Read ${data.drafts.length} super-liked drafts`,
        durationMs: Date.now() - started,
      })
      return okResponse(id, {
        contents: [{ uri, mimeType: 'application/json', text: JSON.stringify(data, null, 2) }],
      })
    }
    if (uri === 'inkspike://drafts/unrated') {
      const data = await listDrafts(db, { filter: 'unrated', limit: 100 })
      await logMcpCall(db, {
        method: 'resources/read',
        toolName: uri,
        status: 'ok',
        summary: `Read ${data.drafts.length} unrated drafts`,
        durationMs: Date.now() - started,
      })
      return okResponse(id, {
        contents: [{ uri, mimeType: 'application/json', text: JSON.stringify(data, null, 2) }],
      })
    }
    return errResponse(id, -32002, `Resource not found: ${uri}`)
  }

  return errResponse(id, -32601, `Method not found: ${msg.method}`)
}
