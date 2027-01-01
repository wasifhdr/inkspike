import { Eye, EyeOff, GitBranch, Plug, Sparkles, ThumbsUp } from 'lucide-react'
import { type FormEvent, useState } from 'react'
import { api, type AuthUser, ApiError } from '../lib/api'
import { Badge, BrandMark, Button, Card, FieldLabel, Input, Spinner } from '../components/ui'

export function LoginPage({ onLoggedIn }: { onLoggedIn: (user: AuthUser) => void }) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)
    setSubmitting(true)
    try {
      const res = await api.auth.login(email.trim(), password)
      onLoggedIn(res.user)
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message)
      } else {
        setError('Could not reach the server. Check your connection and try again.')
      }
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="min-h-screen bg-cream bg-dotgrid text-ink">
      <div className="mx-auto flex min-h-screen max-w-6xl flex-col justify-center px-4 py-10 sm:px-6">
        <div className="grid grid-cols-1 items-center gap-10 lg:grid-cols-[1.15fr_0.85fr] lg:gap-12">
          {/* Left editorial showcase */}
          <div className="space-y-6">
            <div className="inline-flex items-center gap-2.5 rounded-pill border-2 border-ink bg-paper px-3.5 py-1.5 shadow-offset-sm">
              <BrandMark className="size-4 text-ink" />
              <span className="font-display text-base font-extrabold tracking-tight text-ink">
                Inkspike
              </span>
              <span className="h-3.5 w-px bg-sand" aria-hidden="true" />
              <span className="font-mono text-xs text-ink/70">MCP-first copy desk</span>
            </div>

            <div className="space-y-3">
              <h1 className="font-display text-display-sm text-ink sm:text-display">
                Where agent drafts meet your <span className="text-orange">final ink.</span>
              </h1>
              <p className="max-w-xl text-base leading-relaxed text-ink/75">
                Collect product-free X drafts straight from your coding threads, rate what hits your
                voice, and save your own rewrite beside every agent original.
              </p>
            </div>

            {/* Decorative desk specimen preview (aria-hidden, flat Warm Editorial card) */}
            <div
              aria-hidden="true"
              className="hidden overflow-hidden rounded-card border-2 border-ink bg-paper shadow-offset-lg sm:block"
            >
              <div className="flex items-center justify-between border-b border-sand bg-cream/70 px-4 py-2.5">
                <div className="flex items-center gap-2">
                  <GitBranch className="size-3.5 text-blue-deep" />
                  <span className="font-mono text-xs font-bold text-ink">
                    Pre-tool guard timeout notes
                  </span>
                  <span className="rounded-dot border border-sand bg-paper px-1.5 py-0.5 font-mono text-[11px] text-ink/65">
                    workstation-01
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  <Badge tone="pending">
                    <Sparkles className="size-3" />
                    Super liked
                  </Badge>
                  <Badge tone="purple">Edited</Badge>
                </div>
              </div>

              <div className="grid grid-cols-2 divide-x divide-sand">
                <div className="bg-cream/40 p-4">
                  <div className="mb-2 flex items-center justify-between">
                    <span className="text-label uppercase text-ink/60">Agent original</span>
                    <span className="font-mono text-[11px] tabular-nums text-ink/55">268 chars</span>
                  </div>
                  <p className="text-sm leading-relaxed text-ink/85">
                    Turns out pre-tool safety hooks in coding harnesses fail open when they time
                    out under heavy CPU load. A 3-second bash guard does nothing if startup takes 5
                    seconds.
                  </p>
                </div>

                <div className="bg-paper p-4">
                  <div className="mb-2 flex items-center justify-between">
                    <span className="text-label uppercase text-purple-deep">Your edit</span>
                    <span className="font-mono text-[11px] tabular-nums text-ink/55">241 chars</span>
                  </div>
                  <p className="text-sm leading-relaxed text-ink">
                    Discovered the hard way that safety hooks fail open on timeout. Under heavy CPU
                    load, a 3s guard that needs 5s to start lets the blocked command run straight
                    through.
                  </p>
                </div>
              </div>

              <div className="flex items-center justify-between border-t border-sand bg-ink px-4 py-2.5 text-xs text-cream">
                <span className="inline-flex items-center gap-1.5 font-mono">
                  <Plug className="size-3.5 text-gold" />
                  POST /api/mcp · 9 tools · 3 resources
                </span>
                <span className="inline-flex items-center gap-1 font-mono text-green-soft">
                  <ThumbsUp className="size-3" />
                  Agents learn from your edits
                </span>
              </div>
            </div>
          </div>

          {/* Right sign-in card */}
          <div>
            <Card variant="feature" className="p-6 sm:p-7">
              <div className="mb-6">
                <h2 className="text-h2 text-ink">Sign in to your desk</h2>
                <p className="mt-1 text-sm text-ink/70">
                  Private sole-user workspace for reviewing and editing X drafts.
                </p>
              </div>

              <form onSubmit={handleSubmit} className="space-y-4">
                <div>
                  <FieldLabel htmlFor="login-email">Email</FieldLabel>
                  <Input
                    id="login-email"
                    type="email"
                    autoComplete="username"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                  />
                </div>

                <div>
                  <FieldLabel htmlFor="login-password">Password</FieldLabel>
                  <div className="relative">
                    <Input
                      id="login-password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="current-password"
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Enter your password"
                      className="pr-11"
                      error={Boolean(error)}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 cursor-pointer rounded-dot p-1.5 text-ink/60 hover:bg-cream hover:text-ink focus-visible:outline-[3px] focus-visible:outline-ink focus-visible:outline-offset-2"
                    >
                      {showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                    </button>
                  </div>
                </div>

                {error && (
                  <div
                    role="alert"
                    className="rounded-control border border-red/40 bg-red/10 px-3.5 py-2.5 text-sm font-medium text-red-deep"
                  >
                    {error}
                  </div>
                )}

                <Button
                  type="submit"
                  variant="primary"
                  disabled={submitting}
                  className="mt-2 w-full"
                >
                  {submitting && <Spinner className="size-4 border-paper/40 border-t-paper" />}
                  {submitting ? 'Signing in...' : 'Sign in'}
                </Button>
              </form>

              <div className="mt-6 border-t border-sand pt-4 text-xs leading-relaxed text-ink/65">
                Coding agents connect separately over{' '}
                <code className="rounded-dot border border-sand bg-cream px-1.5 py-0.5 font-mono text-[11px] text-ink">
                  /api/mcp
                </code>{' '}
                using a rotatable Bearer token from the MCP tab.
              </div>
            </Card>
          </div>
        </div>
      </div>
    </div>
  )
}
