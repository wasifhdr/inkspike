export type Reaction = 'like' | 'dislike' | 'super_like'

export type FilterKind =
  | 'all'
  | 'unrated'
  | 'super_like'
  | 'like'
  | 'dislike'
  | 'edited'
  | 'posted'

export type SortKind = 'newest' | 'super_first' | 'updated'

export interface EditSnapshot {
  body: string
  savedAt: string
}

export interface Draft {
  id: string
  title: string
  agentBody: string
  userBody: string | null
  editHistory: EditSnapshot[]
  reaction: Reaction | null
  reactionNote: string
  postedToX: boolean
  postedAt: string | null
  sourceThreadId: string
  sourceThreadTitle: string
  sourceThreadLink: string
  sourceMachine: string
  sourceAgent: string
  sourceKey: string | null
  tags: string[]
  createdBy: 'agent' | 'user'
  createdAt: string
  updatedAt: string
  userEditedAt: string | null
}

export interface DraftCounts {
  all: number
  unrated: number
  superLike: number
  like: number
  dislike: number
  edited: number
  posted: number
}

export interface DraftListResponse {
  drafts: Draft[]
  counts: DraftCounts
  total: number
}

export interface McpLogEntry {
  id: string
  method: string
  toolName: string
  status: 'ok' | 'error'
  summary: string
  durationMs: number
  createdAt: string
}

export interface McpSettingsResponse {
  endpointUrl: string
  token: string
  tokenUpdatedAt: string
  recentLogs: McpLogEntry[]
  stats: {
    totalCalls: number
    errorCalls: number
    lastCallAt: string | null
  }
}

export interface FeedbackSummary {
  counts: DraftCounts
  superLiked: Array<{
    id: string
    title: string
    finalBody: string
    wasEdited: boolean
    reactionNote: string
    sourceThreadTitle: string
  }>
  humanRewritePairs: Array<{
    id: string
    title: string
    reaction: Reaction | null
    agentBody: string
    userBody: string
    reactionNote: string
  }>
  disliked: Array<{
    id: string
    title: string
    agentBody: string
    reactionNote: string
  }>
}
