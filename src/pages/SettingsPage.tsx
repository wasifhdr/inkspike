import { Download, KeyRound } from 'lucide-react'
import { type FormEvent, useState } from 'react'
import { api, ApiError } from '../lib/api'
import { Button, Card, FieldLabel, Input, Spinner } from '../components/ui'

export function SettingsPage({
  userEmail,
  onToast,
}: {
  userEmail: string
  onToast: (t: { tone: 'success' | 'warning' | 'error'; title: string; detail?: string }) => void
}) {
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [saving, setSaving] = useState(false)
  const [exporting, setExporting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handlePasswordChange = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)
    if (newPassword.length < 8) {
      setError('New password must be at least 8 characters long.')
      return
    }
    if (newPassword !== confirmPassword) {
      setError('New passwords do not match.')
      return
    }
    setSaving(true)
    try {
      await api.auth.changePassword(currentPassword, newPassword)
      setCurrentPassword('')
      setNewPassword('')
      setConfirmPassword('')
      onToast({
        tone: 'success',
        title: 'Password updated',
        detail: 'Use your new password the next time you sign in.',
      })
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to update password.')
    } finally {
      setSaving(false)
    }
  }

  const handleExport = async () => {
    setExporting(true)
    try {
      const dump = await api.drafts.exportAll()
      const blob = new Blob([JSON.stringify(dump, null, 2)], { type: 'application/json' })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      const day = new Date().toISOString().slice(0, 10)
      a.href = url
      a.download = `inkspike-backup-${day}.json`
      a.click()
      URL.revokeObjectURL(url)
      onToast({
        tone: 'success',
        title: 'Backup downloaded',
        detail: `Saved inkspike-backup-${day}.json`,
      })
    } catch (err) {
      onToast({
        tone: 'error',
        title: 'Export failed',
        detail: err instanceof ApiError ? err.message : 'Try again.',
      })
    } finally {
      setExporting(false)
    }
  }

  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <h1 className="text-h1 text-ink">Settings</h1>
        <p className="mt-1 text-sm text-ink/70">
          Manage your sign-in password and export a local backup of every draft.
        </p>
      </div>

      <Card variant="quiet" className="space-y-4">
        <div className="flex items-center gap-2">
          <KeyRound className="size-4 text-orange-deep" />
          <h2 className="text-h2 text-ink">Account &amp; password</h2>
        </div>

        <p className="text-sm text-ink/75">
          Signed in as{' '}
          <code className="rounded-dot border border-sand bg-cream px-1.5 py-0.5 font-mono text-xs text-ink">
            {userEmail}
          </code>
          .
        </p>

        <form onSubmit={handlePasswordChange} className="max-w-md space-y-3.5 pt-1">
          <div>
            <FieldLabel htmlFor="pw-current">Current password</FieldLabel>
            <Input
              id="pw-current"
              type="password"
              autoComplete="current-password"
              required
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
            />
          </div>
          <div>
            <FieldLabel htmlFor="pw-new">New password</FieldLabel>
            <Input
              id="pw-new"
              type="password"
              autoComplete="new-password"
              required
              minLength={8}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="Minimum 8 characters"
            />
          </div>
          <div>
            <FieldLabel htmlFor="pw-confirm">Confirm new password</FieldLabel>
            <Input
              id="pw-confirm"
              type="password"
              autoComplete="new-password"
              required
              minLength={8}
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
            />
          </div>

          {error && (
            <div
              role="alert"
              className="rounded-control border border-red/40 bg-red/10 px-3 py-2 text-sm font-medium text-red-deep"
            >
              {error}
            </div>
          )}

          <Button type="submit" variant="primary" disabled={saving}>
            {saving && <Spinner className="size-4 border-paper/40 border-t-paper" />}
            {saving ? 'Updating...' : 'Update password'}
          </Button>
        </form>
      </Card>

      <Card variant="quiet" className="space-y-3">
        <h2 className="text-h2 text-ink">Backup &amp; export</h2>
        <p className="text-sm text-ink/75">
          Download all active drafts as JSON, including every agent original, your saved edits,
          edit history, reactions, notes, and T3 thread links.
        </p>
        <div>
          <Button variant="default" size="sm" onClick={handleExport} disabled={exporting}>
            <Download className="size-4" />
            {exporting ? 'Preparing JSON...' : 'Download JSON backup'}
          </Button>
        </div>
      </Card>

      <Card variant="quiet" className="space-y-2.5">
        <h2 className="text-h3 text-ink">Keyboard shortcuts on the Desk</h2>
        <div className="grid grid-cols-1 gap-2 text-sm text-ink/80 sm:grid-cols-2">
          {[
            ['J / K', 'Next or previous draft'],
            ['S', 'Toggle Super like'],
            ['L', 'Toggle Like'],
            ['D', 'Toggle Dislike'],
            ['E', 'Focus Your edit box'],
            ['C', 'Copy active post for X'],
            ['Ctrl + S', 'Save your edit'],
          ].map(([keys, desc]) => (
            <div key={keys} className="flex items-center justify-between gap-2 border-b border-sand/60 py-1.5 last:border-0">
              <span>{desc}</span>
              <kbd className="rounded-dot border border-sand bg-cream px-2 py-0.5 font-mono text-xs font-bold text-ink">
                {keys}
              </kbd>
            </div>
          ))}
        </div>
      </Card>
    </div>
  )
}
