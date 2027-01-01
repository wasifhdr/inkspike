import { type FormEvent, useState } from 'react'
import type { Draft } from '../../shared/types'
import { api, ApiError } from '../lib/api'
import { Button, FieldLabel, Input, Modal, Spinner, Textarea } from './ui'

export function NewDraftModal({
  open,
  onClose,
  onCreated,
}: {
  open: boolean
  onClose: () => void
  onCreated: (draft: Draft) => void
}) {
  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  const [sourceThreadTitle, setSourceThreadTitle] = useState('')
  const [sourceThreadLink, setSourceThreadLink] = useState('')
  const [sourceMachine, setSourceMachine] = useState('')
  const [tagsRaw, setTagsRaw] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const resetAndClose = () => {
    setError(null)
    onClose()
  }

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    if (!title.trim() || !body.trim()) {
      setError('Enter both a title and draft text.')
      return
    }
    setSaving(true)
    setError(null)
    try {
      const tags = tagsRaw
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean)

      const threadIdMatch = sourceThreadLink.trim().match(/\/([^/]+)$/)
      const res = await api.drafts.create({
        title: title.trim(),
        agentBody: body.trim(),
        sourceThreadTitle: sourceThreadTitle.trim(),
        sourceThreadLink: sourceThreadLink.trim(),
        sourceThreadId: threadIdMatch?.[1] ?? '',
        sourceMachine: sourceMachine.trim(),
        sourceAgent: 'manual',
        tags,
      })

      setTitle('')
      setBody('')
      setSourceThreadTitle('')
      setSourceThreadLink('')
      setTagsRaw('')
      onCreated(res.draft)
      onClose()
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to create draft.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal
      open={open}
      onClose={resetAndClose}
      title="New draft"
      description="Add an X draft directly to your desk with an optional thread reference."
      maxWidth="max-w-xl"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <FieldLabel htmlFor="new-title">Working title</FieldLabel>
          <Input
            id="new-title"
            required
            maxLength={160}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g. Safety hooks fail open when they time out"
          />
        </div>

        <div>
          <div className="mb-1.5 flex items-center justify-between">
            <FieldLabel htmlFor="new-body" className="mb-0">
              Draft copy
            </FieldLabel>
            <span className="font-mono text-xs tabular-nums text-ink/60">
              {body.trim().length} chars
            </span>
          </div>
          <Textarea
            id="new-body"
            required
            rows={6}
            value={body}
            onChange={(e) => setBody(e.target.value)}
            placeholder="Write the product-free X post draft..."
          />
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <FieldLabel htmlFor="new-thread-title">Source thread title</FieldLabel>
            <Input
              id="new-thread-title"
              value={sourceThreadTitle}
              onChange={(e) => setSourceThreadTitle(e.target.value)}
              placeholder="Optional thread name"
            />
          </div>
          <div>
            <FieldLabel htmlFor="new-machine">Source machine</FieldLabel>
            <Input
              id="new-machine"
              value={sourceMachine}
              onChange={(e) => setSourceMachine(e.target.value)}
              placeholder="workstation-01"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <FieldLabel htmlFor="new-thread-link">Source thread link</FieldLabel>
            <Input
              id="new-thread-link"
              value={sourceThreadLink}
              onChange={(e) => setSourceThreadLink(e.target.value)}
              placeholder="t3-thread://v2/..."
              className="font-mono text-[13px]"
            />
          </div>
          <div>
            <FieldLabel htmlFor="new-tags">Tags (comma separated)</FieldLabel>
            <Input
              id="new-tags"
              value={tagsRaw}
              onChange={(e) => setTagsRaw(e.target.value)}
              placeholder="hooks, agents, testing"
            />
          </div>
        </div>

        {error && (
          <div
            role="alert"
            className="rounded-control border border-red/40 bg-red/10 px-3 py-2 text-sm font-medium text-red-deep"
          >
            {error}
          </div>
        )}

        <div className="flex justify-end gap-2.5 pt-2">
          <Button variant="default" onClick={resetAndClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" disabled={saving}>
            {saving && <Spinner className="size-4 border-paper/40 border-t-paper" />}
            {saving ? 'Saving...' : 'Create draft'}
          </Button>
        </div>
      </form>
    </Modal>
  )
}
