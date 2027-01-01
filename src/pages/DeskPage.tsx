import {
  ArrowLeft,
  Check,
  CheckCircle2,
  Columns2,
  Copy,
  ExternalLink,
  GitBranch,
  HelpCircle,
  History,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  Sparkles,
  Tag,
  ThumbsDown,
  ThumbsUp,
  Trash2,
  X,
} from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { Draft, DraftCounts, FilterKind, Reaction, SortKind } from '../../shared/types'
import { NewDraftModal } from '../components/NewDraftModal'
import {
  Badge,
  Button,
  Card,
  cn,
  Modal,
  Select,
  Spinner,
  Textarea,
} from '../components/ui'
import { api, ApiError } from '../lib/api'
import { formatExactDate, formatRelativeAge, formatShortDate } from '../lib/date'
import { computeWordDiff, countXCharacters } from '../lib/diff'

const EMPTY_COUNTS: DraftCounts = {
  all: 0,
  unrated: 0,
  superLike: 0,
  like: 0,
  dislike: 0,
  edited: 0,
  posted: 0,
}

const FILTERS: Array<{
  id: FilterKind
  label: string
  countKey: keyof DraftCounts
  dotClass?: string
}> = [
  { id: 'unrated', label: 'Unrated', countKey: 'unrated', dotClass: 'bg-sand' },
  { id: 'super_like', label: 'Super liked', countKey: 'superLike', dotClass: 'bg-gold' },
  { id: 'like', label: 'Liked', countKey: 'like', dotClass: 'bg-green' },
  { id: 'edited', label: 'Edited', countKey: 'edited', dotClass: 'bg-purple' },
  { id: 'dislike', label: 'Disliked', countKey: 'dislike', dotClass: 'bg-red' },
  { id: 'posted', label: 'Posted', countKey: 'posted', dotClass: 'bg-blue' },
  { id: 'all', label: 'All', countKey: 'all' },
]

function readInitialUrlState(): {
  filter: FilterKind
  q: string
  tag: string
  sort: SortKind
  draftId: string | null
} {
  const sp = new URLSearchParams(window.location.search)
  const rawFilter = sp.get('filter') as FilterKind | null
  const validFilters: FilterKind[] = [
    'all',
    'unrated',
    'super_like',
    'like',
    'dislike',
    'edited',
    'posted',
  ]
  const rawSort = sp.get('sort') as SortKind | null
  const validSorts: SortKind[] = ['newest', 'super_first', 'updated']

  return {
    filter: rawFilter && validFilters.includes(rawFilter) ? rawFilter : 'all',
    q: sp.get('q') ?? '',
    tag: sp.get('tag') ?? '',
    sort: rawSort && validSorts.includes(rawSort) ? rawSort : 'newest',
    draftId: sp.get('draft'),
  }
}

function isTypingElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  const tag = target.tagName
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable
}

export function DeskPage({
  onToast,
}: {
  onToast: (t: {
    tone: 'success' | 'warning' | 'error'
    title: string
    detail?: string
    actionLabel?: string
    onAction?: () => void
  }) => void
}) {
  const initial = useMemo(() => readInitialUrlState(), [])

  const [filter, setFilter] = useState<FilterKind>(initial.filter)
  const [searchInput, setSearchInput] = useState(initial.q)
  const [query, setQuery] = useState(initial.q)
  const [activeTag, setActiveTag] = useState(initial.tag)
  const [sort, setSort] = useState<SortKind>(initial.sort)
  const [selectedId, setSelectedId] = useState<string | null>(initial.draftId)
  const [mobileDetailOpen, setMobileDetailOpen] = useState(Boolean(initial.draftId))

  const [drafts, setDrafts] = useState<Draft[]>([])
  const [counts, setCounts] = useState<DraftCounts>(EMPTY_COUNTS)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  // Active draft editing state
  const [editText, setEditText] = useState('')
  const [editDirty, setEditDirty] = useState(false)
  const [savingEdit, setSavingEdit] = useState(false)
  const [compareMode, setCompareMode] = useState<'side_by_side' | 'diff'>('side_by_side')
  const [noteInput, setNoteInput] = useState('')
  const [titleInput, setTitleInput] = useState('')
  const [editingTitle, setEditingTitle] = useState(false)
  const [newTagInput, setNewTagInput] = useState('')
  const [showTagInput, setShowTagInput] = useState(false)
  const [showHistory, setShowHistory] = useState(false)
  const [showShortcuts, setShowShortcuts] = useState(false)
  const [copiedId, setCopiedId] = useState<string | null>(null)

  // Modals
  const [newModalOpen, setNewModalOpen] = useState(false)
  const [deleteTarget, setDeleteTarget] = useState<Draft | null>(null)
  const [deleting, setDeleting] = useState(false)

  const editorRef = useRef<HTMLTextAreaElement | null>(null)

  // Debounce search input
  useEffect(() => {
    const t = window.setTimeout(() => setQuery(searchInput), 200)
    return () => window.clearTimeout(t)
  }, [searchInput])

  // Sync URL query params so filters & selected draft stay shareable/reproducible
  useEffect(() => {
    const sp = new URLSearchParams()
    if (filter !== 'all') sp.set('filter', filter)
    if (query.trim()) sp.set('q', query.trim())
    if (activeTag.trim()) sp.set('tag', activeTag.trim())
    if (sort !== 'newest') sp.set('sort', sort)
    if (selectedId) sp.set('draft', selectedId)
    const qs = sp.toString()
    const nextUrl = `${window.location.pathname}${qs ? `?${qs}` : ''}`
    window.history.replaceState(null, '', nextUrl)
  }, [filter, query, activeTag, sort, selectedId])

  const loadDrafts = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const res = await api.drafts.list({ filter, q: query, tag: activeTag, sort })
      setDrafts(res.drafts)
      setCounts(res.counts)
      setSelectedId((prev) => {
        if (prev && res.drafts.some((d) => d.id === prev)) return prev
        return res.drafts[0]?.id ?? null
      })
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load drafts.')
    } finally {
      setLoading(false)
    }
  }, [filter, query, activeTag, sort])

  useEffect(() => {
    loadDrafts()
  }, [loadDrafts])

  const selectedDraft = useMemo(
    () => drafts.find((d) => d.id === selectedId) ?? null,
    [drafts, selectedId],
  )

  // Hydrate editor fields whenever selected draft switches
  useEffect(() => {
    if (!selectedDraft) {
      setEditText('')
      setEditDirty(false)
      setNoteInput('')
      setTitleInput('')
      setShowHistory(false)
      return
    }
    setEditText(selectedDraft.userBody ?? '')
    setEditDirty(false)
    setNoteInput(selectedDraft.reactionNote ?? '')
    setTitleInput(selectedDraft.title)
    setEditingTitle(false)
    setShowHistory(false)
  }, [selectedDraft?.id, selectedDraft?.userBody, selectedDraft?.reactionNote, selectedDraft?.title])

  const refreshCountsAndPatchLocal = useCallback(
    async (updated: Draft) => {
      setDrafts((prev) => prev.map((d) => (d.id === updated.id ? updated : d)))
      // Re-fetch list quietly so counts & active filter stay exact on the server
      try {
        const res = await api.drafts.list({ filter, q: query, tag: activeTag, sort })
        setDrafts(res.drafts)
        setCounts(res.counts)
        if (!res.drafts.some((d) => d.id === updated.id)) {
          setSelectedId(res.drafts[0]?.id ?? null)
        }
      } catch {
        // Keep optimistic local update if background refresh blips
      }
    },
    [filter, query, activeTag, sort],
  )

  const handleSetReaction = useCallback(
    async (draft: Draft, nextReaction: Reaction) => {
      const targetReaction: Reaction | null = draft.reaction === nextReaction ? null : nextReaction
      try {
        const updated = await api.drafts.patch(draft.id, { reaction: targetReaction })
        await refreshCountsAndPatchLocal(updated)
      } catch (err) {
        onToast({
          tone: 'error',
          title: 'Could not update reaction',
          detail: err instanceof ApiError ? err.message : 'Try again.',
        })
      }
    },
    [onToast, refreshCountsAndPatchLocal],
  )

  const handleSaveEdit = useCallback(async () => {
    if (!selectedDraft) return
    const trimmed = editText.trim()
    if (!trimmed) {
      onToast({
        tone: 'warning',
        title: 'Your edit is empty',
        detail: 'Type your rewrite or use "Clear edit" to remove the saved version.',
      })
      return
    }
    setSavingEdit(true)
    try {
      const updated = await api.drafts.patch(selectedDraft.id, {
        userBody: editText,
        ...(titleInput.trim() && titleInput.trim() !== selectedDraft.title
          ? { title: titleInput.trim() }
          : {}),
      })
      setEditDirty(false)
      await refreshCountsAndPatchLocal(updated)
      onToast({
        tone: 'success',
        title: 'Edit saved beside agent original',
        detail: 'Agents can now read this rewrite via MCP to match your voice.',
      })
    } catch (err) {
      onToast({
        tone: 'error',
        title: 'Could not save edit',
        detail: err instanceof ApiError ? err.message : 'Try again.',
      })
    } finally {
      setSavingEdit(false)
    }
  }, [selectedDraft, editText, titleInput, onToast, refreshCountsAndPatchLocal])

  const handleClearEdit = async () => {
    if (!selectedDraft) return
    setSavingEdit(true)
    try {
      const updated = await api.drafts.patch(selectedDraft.id, { userBody: null })
      setEditText('')
      setEditDirty(false)
      await refreshCountsAndPatchLocal(updated)
      onToast({
        tone: 'warning',
        title: 'Cleared saved edit',
        detail: 'Your previous version was kept in Edit History.',
      })
    } catch (err) {
      onToast({
        tone: 'error',
        title: 'Could not clear edit',
        detail: err instanceof ApiError ? err.message : 'Try again.',
      })
    } finally {
      setSavingEdit(false)
    }
  }

  const handleSaveNote = async () => {
    if (!selectedDraft) return
    if (noteInput.trim() === (selectedDraft.reactionNote ?? '').trim()) return
    try {
      const updated = await api.drafts.patch(selectedDraft.id, { reactionNote: noteInput.trim() })
      setDrafts((prev) => prev.map((d) => (d.id === updated.id ? updated : d)))
    } catch (err) {
      onToast({
        tone: 'error',
        title: 'Could not save note',
        detail: err instanceof ApiError ? err.message : 'Try again.',
      })
    }
  }

  const handleSaveTitle = async () => {
    setEditingTitle(false)
    if (!selectedDraft) return
    const clean = titleInput.trim()
    if (!clean || clean === selectedDraft.title) {
      setTitleInput(selectedDraft.title)
      return
    }
    try {
      const updated = await api.drafts.patch(selectedDraft.id, { title: clean })
      setDrafts((prev) => prev.map((d) => (d.id === updated.id ? updated : d)))
    } catch {
      setTitleInput(selectedDraft.title)
    }
  }

  const handleTogglePosted = async (draft: Draft) => {
    try {
      const updated = await api.drafts.patch(draft.id, { postedToX: !draft.postedToX })
      await refreshCountsAndPatchLocal(updated)
      onToast({
        tone: 'success',
        title: updated.postedToX ? 'Marked as posted on X' : 'Unmarked posted status',
      })
    } catch (err) {
      onToast({
        tone: 'error',
        title: 'Could not update posted status',
        detail: err instanceof ApiError ? err.message : 'Try again.',
      })
    }
  }

  const handleAddTag = async () => {
    if (!selectedDraft) return
    const clean = newTagInput.trim().toLowerCase().replace(/^#+/, '')
    if (!clean) {
      setShowTagInput(false)
      return
    }
    if (selectedDraft.tags.includes(clean)) {
      setNewTagInput('')
      setShowTagInput(false)
      return
    }
    try {
      const updated = await api.drafts.patch(selectedDraft.id, {
        tags: [...selectedDraft.tags, clean],
      })
      setDrafts((prev) => prev.map((d) => (d.id === updated.id ? updated : d)))
      setNewTagInput('')
      setShowTagInput(false)
    } catch (err) {
      onToast({
        tone: 'error',
        title: 'Could not add tag',
        detail: err instanceof ApiError ? err.message : 'Try again.',
      })
    }
  }

  const handleRemoveTag = async (tagToRemove: string) => {
    if (!selectedDraft) return
    try {
      const updated = await api.drafts.patch(selectedDraft.id, {
        tags: selectedDraft.tags.filter((t) => t !== tagToRemove),
      })
      setDrafts((prev) => prev.map((d) => (d.id === updated.id ? updated : d)))
    } catch {
      // ignore
    }
  }

  const handleCopyText = useCallback(
    async (key: string, text: string, label: string) => {
      try {
        await navigator.clipboard.writeText(text)
        setCopiedId(key)
        window.setTimeout(() => setCopiedId((prev) => (prev === key ? null : prev)), 1800)
        onToast({ tone: 'success', title: `Copied ${label}` })
      } catch {
        onToast({ tone: 'error', title: 'Clipboard blocked', detail: 'Copy the text manually.' })
      }
    },
    [onToast],
  )

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return
    const target = deleteTarget
    setDeleting(true)
    try {
      await api.drafts.delete(target.id)
      setDeleteTarget(null)
      await loadDrafts()
      onToast({
        tone: 'warning',
        title: 'Draft deleted',
        detail: target.title,
        actionLabel: 'Undo',
        onAction: async () => {
          try {
            const restored = await api.drafts.restore(target.id)
            await loadDrafts()
            setSelectedId(restored.id)
            onToast({ tone: 'success', title: 'Draft restored', detail: restored.title })
          } catch {
            onToast({ tone: 'error', title: 'Could not restore draft' })
          }
        },
      })
    } catch (err) {
      onToast({
        tone: 'error',
        title: 'Delete failed',
        detail: err instanceof ApiError ? err.message : 'Try again.',
      })
    } finally {
      setDeleting(false)
    }
  }

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        if (selectedDraft && editDirty) {
          e.preventDefault()
          void handleSaveEdit()
        }
        return
      }
      if (isTypingElement(e.target) || newModalOpen || deleteTarget) return
      if (e.metaKey || e.ctrlKey || e.altKey) return

      const key = e.key.toLowerCase()
      if (key === 'j' || key === 'k') {
        if (drafts.length === 0) return
        e.preventDefault()
        const idx = drafts.findIndex((d) => d.id === selectedId)
        const nextIdx =
          key === 'j'
            ? Math.min(drafts.length - 1, idx + 1)
            : Math.max(0, idx <= 0 ? 0 : idx - 1)
        setSelectedId(drafts[nextIdx].id)
      } else if (key === 's' && selectedDraft) {
        e.preventDefault()
        void handleSetReaction(selectedDraft, 'super_like')
      } else if (key === 'l' && selectedDraft) {
        e.preventDefault()
        void handleSetReaction(selectedDraft, 'like')
      } else if (key === 'd' && selectedDraft) {
        e.preventDefault()
        void handleSetReaction(selectedDraft, 'dislike')
      } else if (key === 'e' && selectedDraft) {
        e.preventDefault()
        if (!editText && selectedDraft.userBody === null) {
          setEditText(selectedDraft.agentBody)
          setEditDirty(true)
        }
        editorRef.current?.focus()
      } else if (key === 'c' && selectedDraft) {
        e.preventDefault()
        const activeCopy = selectedDraft.userBody ?? selectedDraft.agentBody
        void handleCopyText(
          'post',
          activeCopy,
          selectedDraft.userBody ? 'your edit for X' : 'agent draft for X',
        )
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [
    drafts,
    selectedId,
    selectedDraft,
    editDirty,
    editText,
    newModalOpen,
    deleteTarget,
    handleSaveEdit,
    handleSetReaction,
    handleCopyText,
  ])

  const agentStats = selectedDraft ? countXCharacters(selectedDraft.agentBody) : null
  const editStats = countXCharacters(editText)
  const diffTokens = useMemo(() => {
    if (!selectedDraft || compareMode !== 'diff') return []
    return computeWordDiff(selectedDraft.agentBody, editText || selectedDraft.userBody || '')
  }, [selectedDraft, compareMode, editText])

  return (
    <div className="space-y-4">
      {/* Compact Desk Header & Filter Strip (hidden on mobile when reading a single draft) */}
      <div className={cn('space-y-4', mobileDetailOpen && selectedDraft && 'hidden lg:block')}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h1 className="text-h1 text-ink">Draft Desk</h1>
            <div className="relative">
              <button
                type="button"
                onClick={() => setShowShortcuts((v) => !v)}
                aria-label="Keyboard shortcuts"
                aria-expanded={showShortcuts}
                className="inline-flex cursor-pointer items-center justify-center rounded-pill border border-sand bg-paper p-1 text-ink/65 hover:border-ink hover:text-ink focus-visible:outline-[3px] focus-visible:outline-ink focus-visible:outline-offset-2"
              >
                <HelpCircle className="size-4" />
              </button>
              {showShortcuts && (
                <div className="absolute left-0 top-9 z-30 w-64 rounded-card border-2 border-ink bg-paper p-3.5 text-xs shadow-offset-lg">
                  <div className="mb-2 flex items-center justify-between">
                    <span className="text-label uppercase text-ink">Shortcuts</span>
                    <button
                      type="button"
                      onClick={() => setShowShortcuts(false)}
                      className="cursor-pointer rounded-dot p-0.5 text-ink/60 hover:text-ink"
                    >
                      <X className="size-3.5" />
                    </button>
                  </div>
                  <div className="space-y-1.5 text-ink/80">
                    {[
                      ['J / K', 'Move through list'],
                      ['S / L / D', 'Super like, Like, Dislike'],
                      ['E', 'Start or focus edit'],
                      ['C', 'Copy active text for X'],
                      ['Ctrl+S', 'Save your edit'],
                    ].map(([k, desc]) => (
                      <div key={k} className="flex items-center justify-between gap-2">
                        <span>{desc}</span>
                        <kbd className="rounded-dot border border-sand bg-cream px-1.5 py-0.5 font-mono text-[11px] font-bold text-ink">
                          {k}
                        </kbd>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
          <p className="mt-0.5 text-sm text-ink/70">
            Rate agent drafts, keep your rewrite beside the original, and trace every post to its
            thread.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button
            variant="default"
            size="sm"
            onClick={loadDrafts}
            disabled={loading}
            aria-label="Refresh drafts"
          >
            <RefreshCw className={cn('size-4', loading && 'animate-spin')} />
            <span className="hidden sm:inline">Refresh</span>
          </Button>
          <Button variant="primary" size="md" onClick={() => setNewModalOpen(true)}>
            <Plus className="size-4" />
            New draft
          </Button>
        </div>
      </div>

      {/* Slim Clickable Figure Strip */}
      <div
        role="tablist"
        aria-label="Filter drafts by state"
        className="flex flex-wrap items-center gap-1.5"
      >
        {FILTERS.map((f) => {
          const active = filter === f.id
          const count = counts[f.countKey]
          return (
            <button
              key={f.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => {
                setFilter(f.id)
                setMobileDetailOpen(false)
              }}
              className={cn(
                'inline-flex cursor-pointer items-center gap-2 rounded-pill border px-3 py-1.5 text-sm font-bold transition-colors duration-100',
                'focus-visible:outline-[3px] focus-visible:outline-ink focus-visible:outline-offset-2',
                active
                  ? 'border-ink bg-ink text-paper'
                  : 'border-sand bg-paper text-ink hover:border-ink hover:bg-cream',
              )}
            >
              {f.dotClass && (
                <span
                  className={cn('size-2 rounded-pill', active ? 'bg-gold' : f.dotClass)}
                  aria-hidden="true"
                />
              )}
              <span>{f.label}</span>
              <span
                className={cn(
                  'rounded-pill px-1.5 py-0.5 font-mono text-xs tabular-nums leading-none',
                  active ? 'bg-paper/15 text-cream' : 'bg-cream text-ink/75',
                )}
              >
                {count}
              </span>
            </button>
          )
        })}
      </div>

      {/* Search, active tag & sort row */}
      <div className="flex flex-wrap items-center gap-2.5">
        <div className="relative min-w-[220px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink/50" />
          <input
            type="search"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Search titles, copy, threads, or tags..."
            aria-label="Search drafts"
            className="w-full rounded-control border-2 border-ink bg-paper py-1.5 pl-9 pr-8 text-sm text-ink placeholder:text-ink/45 focus-visible:outline-[3px] focus-visible:outline-ink focus-visible:outline-offset-2"
          />
          {searchInput && (
            <button
              type="button"
              onClick={() => setSearchInput('')}
              aria-label="Clear search"
              className="absolute right-2 top-1/2 -translate-y-1/2 cursor-pointer rounded-dot p-1 text-ink/55 hover:bg-cream hover:text-ink"
            >
              <X className="size-3.5" />
            </button>
          )}
        </div>

        {activeTag && (
          <button
            type="button"
            onClick={() => setActiveTag('')}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-pill border-2 border-ink bg-cream px-3 py-1 text-xs font-bold text-ink hover:bg-paper"
          >
            <Tag className="size-3 text-orange-deep" />
            #{activeTag}
            <X className="size-3" />
          </button>
        )}

        <div className="flex items-center gap-2">
          <label htmlFor="sort-select" className="text-xs font-bold text-ink/70">
            Sort
          </label>
          <Select
            id="sort-select"
            value={sort}
            onChange={(e) => setSort(e.target.value as SortKind)}
          >
            <option value="newest">Newest first</option>
            <option value="super_first">Super liked first</option>
            <option value="updated">Recently updated</option>
          </Select>
        </div>
      </div>
      </div>

      {/* Error banner (never pretends empty!) */}
      {error && (
        <Card variant="quiet" className="flex flex-wrap items-center justify-between gap-3 border-red/50 bg-red/10 py-3.5">
          <p className="text-sm font-bold text-red-deep">{error}</p>
          <Button size="sm" variant="default" onClick={loadDrafts}>
            Retry
          </Button>
        </Card>
      )}

      {/* Main Master-Detail Split Workbench */}
      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[340px_minmax(0,1fr)] xl:grid-cols-[370px_minmax(0,1fr)]">
        {/* LEFT: Draft Queue */}
        <section
          aria-label="Draft queue"
          className={cn(
            'overflow-hidden rounded-card border-2 border-ink bg-paper shadow-offset',
            mobileDetailOpen && selectedDraft ? 'hidden lg:block' : 'block',
          )}
        >
          <div className="flex items-center justify-between border-b border-sand bg-cream/65 px-4 py-2.5">
            <span className="text-label uppercase text-ink/70">
              Showing {drafts.length} {drafts.length === 1 ? 'draft' : 'drafts'}
            </span>
            {(filter !== 'all' || query || activeTag) && (
              <button
                type="button"
                onClick={() => {
                  setFilter('all')
                  setSearchInput('')
                  setQuery('')
                  setActiveTag('')
                }}
                className="cursor-pointer text-xs font-bold text-orange-deep underline hover:text-ink"
              >
                Reset
              </button>
            )}
          </div>

          <div className="max-h-[calc(100vh-280px)] divide-y divide-sand overflow-y-auto">
            {loading && drafts.length === 0 ? (
              <div className="space-y-3 p-4">
                {[1, 2, 3, 4].map((i) => (
                  <div key={i} className="space-y-2 rounded-control bg-cream/70 p-3">
                    <div className="h-4 w-3/4 animate-pulse rounded-dot bg-sand/60" />
                    <div className="h-3 w-full animate-pulse rounded-dot bg-sand/40" />
                    <div className="h-3 w-1/2 animate-pulse rounded-dot bg-sand/40" />
                  </div>
                ))}
              </div>
            ) : drafts.length === 0 ? (
              <div className="px-5 py-10 text-center">
                <p className="font-display text-xl font-extrabold text-ink">
                  Nothing in <span className="text-orange">this tray.</span>
                </p>
                <p className="mt-1.5 text-sm text-ink/70">
                  {filter === 'all' && !query && !activeTag
                    ? 'Create your first draft or connect a coding agent over MCP.'
                    : 'No drafts match your active filter or search term.'}
                </p>
                <div className="mt-4 flex justify-center gap-2">
                  {(filter !== 'all' || query || activeTag) && (
                    <Button
                      size="sm"
                      variant="default"
                      onClick={() => {
                        setFilter('all')
                        setSearchInput('')
                        setQuery('')
                        setActiveTag('')
                      }}
                    >
                      Show all drafts
                    </Button>
                  )}
                  <Button size="sm" variant="ink" onClick={() => setNewModalOpen(true)}>
                    New draft
                  </Button>
                </div>
              </div>
            ) : (
              drafts.map((draft) => {
                const isSelected = draft.id === selectedId
                const preview = draft.userBody ?? draft.agentBody
                return (
                  <div
                    key={draft.id}
                    className={cn(
                      'group relative px-4 py-3.5 transition-colors duration-100',
                      isSelected ? 'bg-cream' : 'bg-paper hover:bg-cream/55',
                    )}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedId(draft.id)
                        setMobileDetailOpen(true)
                      }}
                      className="block w-full cursor-pointer text-left focus-visible:outline-[3px] focus-visible:outline-ink focus-visible:outline-offset-2"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="line-clamp-2 text-[15px] font-bold leading-snug text-ink">
                          {draft.title}
                        </h3>
                        {isSelected && (
                          <span
                            className="mt-1.5 size-2 shrink-0 rounded-pill bg-orange"
                            aria-hidden="true"
                          />
                        )}
                      </div>

                      <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-ink/70">
                        {preview}
                      </p>

                      <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                        {draft.reaction === 'super_like' && (
                          <Badge tone="pending">
                            <Sparkles className="size-3" />
                            Super
                          </Badge>
                        )}
                        {draft.reaction === 'like' && (
                          <Badge tone="success">
                            <ThumbsUp className="size-3" />
                            Liked
                          </Badge>
                        )}
                        {draft.reaction === 'dislike' && (
                          <Badge tone="failed">
                            <ThumbsDown className="size-3" />
                            Disliked
                          </Badge>
                        )}
                        {draft.userBody !== null && <Badge tone="purple">Edited</Badge>}
                        {draft.postedToX && <Badge tone="info">Posted</Badge>}
                      </div>

                      <div className="mt-2 flex items-center justify-between gap-2 text-[11px] text-ink/60">
                        <span className="inline-flex min-w-0 items-center gap-1 truncate font-mono">
                          <GitBranch className="size-3 shrink-0 text-blue-deep" />
                          <span className="truncate">
                            {draft.sourceThreadTitle || 'Manual draft'}
                          </span>
                        </span>
                        <span
                          className="shrink-0 font-mono tabular-nums"
                          title={formatExactDate(draft.createdAt)}
                        >
                          {formatRelativeAge(draft.createdAt)}
                        </span>
                      </div>
                    </button>

                    {/* Quick row reactions (hover, focus-within, and touch-always-visible) */}
                    <div className="hover-reveal mt-2 flex items-center gap-1 border-t border-sand/60 pt-2">
                      <button
                        type="button"
                        onClick={() => void handleSetReaction(draft, 'super_like')}
                        aria-label={`Super like ${draft.title}`}
                        className={cn(
                          'inline-flex cursor-pointer items-center gap-1 rounded-dot border px-2 py-0.5 text-[11px] font-bold transition-colors',
                          draft.reaction === 'super_like'
                            ? 'border-ink bg-gold/30 text-gold-deep'
                            : 'border-sand bg-paper text-ink/75 hover:border-ink hover:bg-cream',
                        )}
                      >
                        <Sparkles className="size-3" />
                        Super
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleSetReaction(draft, 'like')}
                        aria-label={`Like ${draft.title}`}
                        className={cn(
                          'inline-flex cursor-pointer items-center gap-1 rounded-dot border px-2 py-0.5 text-[11px] font-bold transition-colors',
                          draft.reaction === 'like'
                            ? 'border-ink bg-green/25 text-green-deep'
                            : 'border-sand bg-paper text-ink/75 hover:border-ink hover:bg-cream',
                        )}
                      >
                        <ThumbsUp className="size-3" />
                        Like
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleSetReaction(draft, 'dislike')}
                        aria-label={`Dislike ${draft.title}`}
                        className={cn(
                          'inline-flex cursor-pointer items-center gap-1 rounded-dot border px-2 py-0.5 text-[11px] font-bold transition-colors',
                          draft.reaction === 'dislike'
                            ? 'border-ink bg-red/20 text-red-deep'
                            : 'border-sand bg-paper text-ink/75 hover:border-ink hover:bg-cream',
                        )}
                      >
                        <ThumbsDown className="size-3" />
                        Dislike
                      </button>
                    </div>
                  </div>
                )
              })
            )}
          </div>
        </section>

        {/* RIGHT: Editorial Desk */}
        <section
          aria-label="Draft editor and comparison"
          className={cn(
            'min-w-0 overflow-hidden rounded-card border-2 border-ink bg-paper shadow-offset',
            !mobileDetailOpen && selectedDraft ? 'hidden lg:block' : 'block',
          )}
        >
          {!selectedDraft ? (
            <div className="flex min-h-[420px] flex-col items-center justify-center p-10 text-center">
              <p className="font-display text-display-sm text-ink">
                Pick a draft to <span className="text-orange">open the desk.</span>
              </p>
              <p className="mt-2 max-w-md text-sm text-ink/70">
                Select any post from the queue on the left to inspect its thread source, rate it, or
                write your own version beside the agent original.
              </p>
            </div>
          ) : (
            <div>
              {/* Mobile back button */}
              <div className="border-b border-sand bg-cream/60 px-4 py-2 lg:hidden">
                <button
                  type="button"
                  onClick={() => setMobileDetailOpen(false)}
                  className="inline-flex cursor-pointer items-center gap-1.5 text-sm font-bold text-ink"
                >
                  <ArrowLeft className="size-4" />
                  Back to draft list
                </button>
              </div>

              {/* 1. Title + Triage Action Bar */}
              <div className="space-y-3 border-b border-sand bg-cream/55 px-5 py-4">
                <div className="space-y-1.5">
                  {editingTitle ? (
                    <input
                      type="text"
                      autoFocus
                      value={titleInput}
                      onChange={(e) => setTitleInput(e.target.value)}
                      onBlur={() => void handleSaveTitle()}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') e.currentTarget.blur()
                        if (e.key === 'Escape') {
                          setTitleInput(selectedDraft.title)
                          setEditingTitle(false)
                        }
                      }}
                      aria-label="Edit draft working title"
                      className="w-full rounded-control border-2 border-ink bg-paper px-2.5 py-1 text-h2 text-ink focus:outline-none"
                    />
                  ) : (
                    <button
                      type="button"
                      onClick={() => setEditingTitle(true)}
                      title="Click to rename title"
                      className="block w-full cursor-pointer rounded-dot px-1 -mx-1 text-left text-h2 leading-snug text-ink hover:bg-paper/70 focus-visible:outline-[3px] focus-visible:outline-ink focus-visible:outline-offset-2"
                    >
                      {selectedDraft.title}
                    </button>
                  )}

                  <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-ink/65">
                    <span className="font-mono">{selectedDraft.id}</span>
                    <span className="font-mono tabular-nums">
                      Created {formatExactDate(selectedDraft.createdAt)}
                    </span>
                    {selectedDraft.sourceAgent && (
                      <span className="rounded-dot border border-sand bg-paper px-1.5 py-0.5 font-mono text-[11px] text-ink/75">
                        {selectedDraft.sourceAgent}
                      </span>
                    )}
                  </div>
                </div>

                {/* Reaction Bar + Primary Actions */}
                <div className="flex flex-wrap items-center justify-between gap-2.5 pt-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void handleSetReaction(selectedDraft, 'super_like')}
                      aria-pressed={selectedDraft.reaction === 'super_like'}
                      className={cn(
                        'inline-flex cursor-pointer items-center gap-1.5 rounded-control border-2 border-ink px-3 py-1.5 text-sm font-bold transition-[transform,box-shadow,background-color] duration-100',
                        'focus-visible:outline-[3px] focus-visible:outline-ink focus-visible:outline-offset-2',
                        selectedDraft.reaction === 'super_like'
                          ? 'translate-x-[2px] translate-y-[2px] bg-gold/30 text-gold-deep shadow-none'
                          : 'bg-paper text-ink shadow-offset-sm hover:bg-gold/15',
                      )}
                    >
                      <Sparkles className="size-4" />
                      Super like
                    </button>

                    <button
                      type="button"
                      onClick={() => void handleSetReaction(selectedDraft, 'like')}
                      aria-pressed={selectedDraft.reaction === 'like'}
                      className={cn(
                        'inline-flex cursor-pointer items-center gap-1.5 rounded-control border-2 border-ink px-3 py-1.5 text-sm font-bold transition-[transform,box-shadow,background-color] duration-100',
                        'focus-visible:outline-[3px] focus-visible:outline-ink focus-visible:outline-offset-2',
                        selectedDraft.reaction === 'like'
                          ? 'translate-x-[2px] translate-y-[2px] bg-green/25 text-green-deep shadow-none'
                          : 'bg-paper text-ink shadow-offset-sm hover:bg-green/15',
                      )}
                    >
                      <ThumbsUp className="size-4" />
                      Like
                    </button>

                    <button
                      type="button"
                      onClick={() => void handleSetReaction(selectedDraft, 'dislike')}
                      aria-pressed={selectedDraft.reaction === 'dislike'}
                      className={cn(
                        'inline-flex cursor-pointer items-center gap-1.5 rounded-control border-2 border-ink px-3 py-1.5 text-sm font-bold transition-[transform,box-shadow,background-color] duration-100',
                        'focus-visible:outline-[3px] focus-visible:outline-ink focus-visible:outline-offset-2',
                        selectedDraft.reaction === 'dislike'
                          ? 'translate-x-[2px] translate-y-[2px] bg-red/20 text-red-deep shadow-none'
                          : 'bg-paper text-ink shadow-offset-sm hover:bg-red/12',
                      )}
                    >
                      <ThumbsDown className="size-4" />
                      Dislike
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      size="sm"
                      variant="ink"
                      onClick={() =>
                        void handleCopyText(
                          'post',
                          selectedDraft.userBody ?? selectedDraft.agentBody,
                          selectedDraft.userBody ? 'your edit for X' : 'agent draft for X',
                        )
                      }
                    >
                      {copiedId === 'post' ? (
                        <Check className="size-3.5 text-green-soft" />
                      ) : (
                        <Copy className="size-3.5" />
                      )}
                      {copiedId === 'post'
                        ? 'Copied'
                        : selectedDraft.userBody
                          ? 'Copy edit for X'
                          : 'Copy for X'}
                    </Button>

                    <Button
                      size="sm"
                      variant="default"
                      onClick={() => void handleTogglePosted(selectedDraft)}
                      className={cn(
                        selectedDraft.postedToX &&
                          'border-blue-deep bg-blue/15 text-blue-deep hover:bg-blue/20',
                      )}
                    >
                      {selectedDraft.postedToX ? (
                        <CheckCircle2 className="size-3.5" />
                      ) : (
                        <Send className="size-3.5" />
                      )}
                      {selectedDraft.postedToX ? 'Posted on X' : 'Mark posted'}
                    </Button>

                    <Button
                      size="sm"
                      variant="danger-ghost"
                      onClick={() => setDeleteTarget(selectedDraft)}
                      aria-label="Delete draft"
                    >
                      <Trash2 className="size-4" />
                      Delete
                    </Button>
                  </div>
                </div>

                {selectedDraft.postedToX && selectedDraft.postedAt && (
                  <p className="font-mono text-xs text-blue-deep">
                    Posted on X: {formatShortDate(selectedDraft.postedAt)}
                  </p>
                )}
              </div>

              {/* 2. Source Thread Reference & Metadata Strip */}
              <div className="space-y-2.5 border-b border-sand bg-paper px-5 py-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex min-w-0 flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1.5 text-label uppercase text-blue-deep">
                      <GitBranch className="size-3.5" />
                      Source thread
                    </span>

                    {selectedDraft.sourceThreadLink ? (
                      <a
                        href={selectedDraft.sourceThreadLink}
                        className="inline-flex items-center gap-1 font-bold text-sm text-ink underline decoration-orange hover:text-orange-deep"
                      >
                        <span>
                          {selectedDraft.sourceThreadTitle || selectedDraft.sourceThreadId || 'Open thread'}
                        </span>
                        <ExternalLink className="size-3.5 shrink-0" />
                      </a>
                    ) : (
                      <span className="text-sm font-bold text-ink">
                        {selectedDraft.sourceThreadTitle || 'No source thread attached'}
                      </span>
                    )}

                    {selectedDraft.sourceMachine && (
                      <span className="rounded-dot border border-sand bg-cream px-2 py-0.5 font-mono text-xs text-ink/75">
                        {selectedDraft.sourceMachine}
                      </span>
                    )}
                  </div>

                  {selectedDraft.sourceThreadLink && (
                    <button
                      type="button"
                      onClick={() =>
                        void handleCopyText('thread', selectedDraft.sourceThreadLink, 'thread link')
                      }
                      className="inline-flex cursor-pointer items-center gap-1 rounded-dot border border-sand bg-cream px-2 py-1 font-mono text-xs font-bold text-ink hover:border-ink"
                    >
                      {copiedId === 'thread' ? (
                        <Check className="size-3 text-green-deep" />
                      ) : (
                        <Copy className="size-3" />
                      )}
                      {copiedId === 'thread' ? 'Link copied' : 'Copy thread link'}
                    </button>
                  )}
                </div>

                {selectedDraft.sourceThreadLink && (
                  <p className="truncate font-mono text-xs text-ink/55">
                    {selectedDraft.sourceThreadLink}
                  </p>
                )}

                {/* Tags + 1-line note for agents */}
                <div className="flex flex-wrap items-center gap-2 pt-0.5">
                  {selectedDraft.tags.map((tag) => (
                    <span
                      key={tag}
                      className="inline-flex items-center gap-1 rounded-pill border border-sand bg-cream px-2.5 py-0.5 text-xs font-medium text-ink"
                    >
                      <button
                        type="button"
                        onClick={() => setActiveTag(tag)}
                        className="cursor-pointer hover:text-orange-deep"
                      >
                        #{tag}
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleRemoveTag(tag)}
                        aria-label={`Remove tag ${tag}`}
                        className="cursor-pointer text-ink/45 hover:text-red-deep"
                      >
                        <X className="size-3" />
                      </button>
                    </span>
                  ))}

                  {showTagInput ? (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault()
                        void handleAddTag()
                      }}
                      className="inline-flex items-center gap-1"
                    >
                      <input
                        type="text"
                        autoFocus
                        value={newTagInput}
                        onChange={(e) => setNewTagInput(e.target.value)}
                        onBlur={() => void handleAddTag()}
                        placeholder="tag name"
                        className="w-28 rounded-pill border border-ink bg-paper px-2.5 py-0.5 text-xs text-ink focus:outline-none"
                      />
                    </form>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setShowTagInput(true)}
                      className="inline-flex cursor-pointer items-center gap-1 rounded-pill border border-dashed border-sand px-2.5 py-0.5 text-xs font-bold text-ink/65 hover:border-ink hover:text-ink"
                    >
                      <Plus className="size-3" />
                      Add tag
                    </button>
                  )}

                  <div className="min-w-[220px] flex-1">
                    <input
                      type="text"
                      value={noteInput}
                      onChange={(e) => setNoteInput(e.target.value)}
                      onBlur={() => void handleSaveNote()}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') e.currentTarget.blur()
                      }}
                      placeholder="Feedback note for agents (e.g. punchy hook, cut filler)..."
                      aria-label="Feedback note for agents"
                      className="w-full rounded-control border border-sand bg-cream/60 px-3 py-1 text-xs text-ink placeholder:text-ink/45 focus:border-ink focus:bg-paper focus:outline-none"
                    />
                  </div>
                </div>
              </div>

              {/* 3. Side-by-Side Comparison Workspace */}
              <div className="space-y-4 p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setCompareMode('side_by_side')}
                      className={cn(
                        'inline-flex cursor-pointer items-center gap-1.5 rounded-pill px-3 py-1 text-xs font-bold transition-colors',
                        compareMode === 'side_by_side'
                          ? 'bg-ink text-paper'
                          : 'text-ink/70 hover:bg-cream hover:text-ink',
                      )}
                    >
                      <Columns2 className="size-3.5" />
                      Side by side
                    </button>
                    <button
                      type="button"
                      onClick={() => setCompareMode('diff')}
                      disabled={!editText && selectedDraft.userBody === null}
                      className={cn(
                        'inline-flex cursor-pointer items-center gap-1.5 rounded-pill px-3 py-1 text-xs font-bold transition-colors disabled:pointer-events-none disabled:opacity-45',
                        compareMode === 'diff'
                          ? 'bg-ink text-paper'
                          : 'text-ink/70 hover:bg-cream hover:text-ink',
                      )}
                    >
                      Word diff
                    </button>
                  </div>

                  <div className="flex items-center gap-2">
                    {selectedDraft.editHistory.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setShowHistory((v) => !v)}
                        className="inline-flex cursor-pointer items-center gap-1 rounded-pill border border-sand bg-cream px-2.5 py-1 text-xs font-bold text-ink hover:border-ink"
                      >
                        <History className="size-3.5" />
                        History ({selectedDraft.editHistory.length})
                      </button>
                    )}
                    <span className="text-xs text-ink/60">
                      Original stays preserved beside your edit
                    </span>
                  </div>
                </div>

                {/* Edit History Drawer */}
                {showHistory && selectedDraft.editHistory.length > 0 && (
                  <div className="rounded-control border border-sand bg-cream/65 p-3.5">
                    <div className="mb-2 flex items-center justify-between">
                      <span className="text-label uppercase text-ink/70">Previous saved edits</span>
                      <button
                        type="button"
                        onClick={() => setShowHistory(false)}
                        className="cursor-pointer text-xs font-bold text-ink/60 hover:text-ink"
                      >
                        Close
                      </button>
                    </div>
                    <div className="max-h-48 space-y-2 overflow-y-auto">
                      {selectedDraft.editHistory.map((snap, idx) => (
                        <div
                          key={`${snap.savedAt}-${idx}`}
                          className="flex items-start justify-between gap-3 rounded-dot border border-sand bg-paper p-2.5"
                        >
                          <div className="min-w-0">
                            <p className="font-mono text-[11px] text-ink/60">
                              {formatExactDate(snap.savedAt)}
                            </p>
                            <p className="mt-1 line-clamp-2 whitespace-pre-wrap text-xs text-ink/85">
                              {snap.body}
                            </p>
                          </div>
                          <Button
                            size="sm"
                            variant="default"
                            onClick={() => {
                              setEditText(snap.body)
                              setEditDirty(true)
                              setShowHistory(false)
                            }}
                          >
                            Load
                          </Button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {compareMode === 'diff' ? (
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-ink/70">
                      <span>Comparing Agent original against Your edit</span>
                      <div className="flex items-center gap-3">
                        <span className="inline-flex items-center gap-1">
                          <span className="inline-block size-2.5 rounded-dot bg-red/25" />
                          Removed
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <span className="inline-block size-2.5 rounded-dot bg-green/30" />
                          Added
                        </span>
                      </div>
                    </div>
                    <div className="rounded-control border border-sand bg-cream/40 p-4 text-[15px] leading-relaxed whitespace-pre-wrap">
                      {diffTokens.map((tok, i) =>
                        tok.kind === 'remove' ? (
                          <del
                            key={i}
                            className="rounded-dot bg-red/18 px-0.5 text-red-deep line-through"
                          >
                            {tok.text}
                          </del>
                        ) : tok.kind === 'add' ? (
                          <ins
                            key={i}
                            className="rounded-dot bg-green/22 px-0.5 text-green-deep no-underline"
                          >
                            {tok.text}
                          </ins>
                        ) : (
                          <span key={i}>{tok.text}</span>
                        ),
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
                    {/* Agent Original (Immutable Left Column) */}
                    <div className="flex flex-col">
                      <div className="mb-2 flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="text-label uppercase text-ink/75">Agent original</span>
                          <Badge tone="neutral">Preserved</Badge>
                        </div>
                        <div className="flex items-center gap-2">
                          {agentStats && (
                            <span className="font-mono text-xs tabular-nums text-ink/60">
                              {agentStats.chars} chars · {agentStats.words}w
                            </span>
                          )}
                          <button
                            type="button"
                            onClick={() =>
                              void handleCopyText('agent', selectedDraft.agentBody, 'agent original')
                            }
                            aria-label="Copy agent original"
                            className="cursor-pointer rounded-dot border border-sand bg-cream px-1.5 py-0.5 font-mono text-[11px] font-bold text-ink hover:border-ink"
                          >
                            {copiedId === 'agent' ? 'Copied' : 'Copy'}
                          </button>
                        </div>
                      </div>

                      <div className="min-h-[280px] flex-1 rounded-control border border-sand bg-cream/55 p-4 text-[15px] leading-relaxed whitespace-pre-wrap text-ink">
                        {selectedDraft.agentBody}
                      </div>
                    </div>

                    {/* User Edit (Right Column — saved beside original) */}
                    <div className="flex flex-col">
                      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="text-label uppercase text-purple-deep">Your edit</span>
                          {editDirty ? (
                            <Badge tone="pending">Unsaved</Badge>
                          ) : selectedDraft.userBody !== null ? (
                            <Badge tone="purple">Saved</Badge>
                          ) : (
                            <Badge tone="neutral">Not edited yet</Badge>
                          )}
                        </div>
                        <span className="font-mono text-xs tabular-nums text-ink/60">
                          {editStats.chars} chars · {editStats.words}w
                          {editStats.chars > 0 && (
                            <span className="ml-1.5 text-ink/50">
                              ({editStats.tier === 'standard' ? '≤280' : 'long post'})
                            </span>
                          )}
                        </span>
                      </div>

                      <Textarea
                        ref={editorRef}
                        value={editText}
                        onChange={(e) => {
                          setEditText(e.target.value)
                          setEditDirty(true)
                        }}
                        rows={11}
                        placeholder="Write your own take here, or click 'Copy from agent' below to start from the agent draft..."
                        aria-label="Your edited draft"
                        className="min-h-[280px] flex-1"
                      />

                      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <Button
                            size="sm"
                            variant="ink"
                            disabled={savingEdit || !editDirty}
                            onClick={() => void handleSaveEdit()}
                          >
                            {savingEdit && (
                              <Spinner className="size-3.5 border-paper/40 border-t-paper" />
                            )}
                            {savingEdit ? 'Saving...' : 'Save edit'}
                          </Button>

                          <Button
                            size="sm"
                            variant="default"
                            disabled={savingEdit}
                            onClick={() => {
                              setEditText(selectedDraft.agentBody)
                              setEditDirty(true)
                              editorRef.current?.focus()
                            }}
                          >
                            Copy from agent
                          </Button>

                          {selectedDraft.userBody !== null && (
                            <Button
                              size="sm"
                              variant="ghost"
                              disabled={savingEdit}
                              onClick={() => void handleClearEdit()}
                            >
                              <RotateCcw className="size-3.5" />
                              Clear edit
                            </Button>
                          )}
                        </div>

                        {selectedDraft.userEditedAt && !editDirty && (
                          <span className="font-mono text-[11px] tabular-nums text-ink/60">
                            Saved {formatShortDate(selectedDraft.userEditedAt)}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </section>
      </div>

      {/* New draft modal */}
      <NewDraftModal
        open={newModalOpen}
        onClose={() => setNewModalOpen(false)}
        onCreated={async (created) => {
          setFilter('all')
          setSearchInput('')
          setQuery('')
          setActiveTag('')
          await loadDrafts()
          setSelectedId(created.id)
          setMobileDetailOpen(true)
          onToast({ tone: 'success', title: 'Draft added to desk', detail: created.title })
        }}
      />

      {/* Delete confirmation modal */}
      <Modal
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title="Delete this draft?"
        description="You can still restore it from the Undo notification for a few seconds."
      >
        {deleteTarget && (
          <div className="rounded-control border border-sand bg-cream p-3 text-sm font-bold text-ink">
            {deleteTarget.title}
          </div>
        )}
        <div className="mt-5 flex justify-end gap-2.5">
          <Button variant="default" onClick={() => setDeleteTarget(null)} disabled={deleting}>
            Cancel
          </Button>
          <Button variant="danger" onClick={() => void handleConfirmDelete()} disabled={deleting}>
            {deleting && <Spinner className="size-4 border-paper/40 border-t-paper" />}
            Delete draft
          </Button>
        </div>
      </Modal>
    </div>
  )
}
