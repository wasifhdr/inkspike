import { LogOut, Plug, Settings, SquarePen } from 'lucide-react'
import type { ReactNode } from 'react'
import { BrandMark, cn } from './ui'

export type NavTab = 'desk' | 'mcp' | 'settings'

export function AppShell({
  activeTab,
  onNavigate,
  userEmail,
  onLogout,
  children,
}: {
  activeTab: NavTab
  onNavigate: (tab: NavTab) => void
  userEmail: string
  onLogout: () => void
  children: ReactNode
}) {
  const navItems: Array<{ id: NavTab; label: string; icon: typeof SquarePen }> = [
    { id: 'desk', label: 'Desk', icon: SquarePen },
    { id: 'mcp', label: 'MCP & Agents', icon: Plug },
    { id: 'settings', label: 'Settings', icon: Settings },
  ]

  return (
    <div className="min-h-screen bg-cream text-ink">
      <header className="sticky top-0 z-40 border-b border-cream/10 bg-ink text-paper">
        <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-3 px-4 sm:px-6">
          <div className="flex items-center gap-4 sm:gap-6">
            <button
              type="button"
              onClick={() => onNavigate('desk')}
              className="inline-flex cursor-pointer items-center gap-2 rounded-control px-1 py-1 font-display text-lg font-extrabold tracking-tight text-paper focus-visible:outline-[3px] focus-visible:outline-gold focus-visible:outline-offset-2"
            >
              <BrandMark className="size-5 text-paper" />
              <span>Inkspike</span>
            </button>

            <nav aria-label="Primary" className="hidden items-center gap-1 sm:flex">
              {navItems.map((item) => {
                const Icon = item.icon
                const active = activeTab === item.id
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onNavigate(item.id)}
                    aria-current={active ? 'page' : undefined}
                    className={cn(
                      'inline-flex cursor-pointer items-center gap-1.5 rounded-pill px-3 py-1.5 text-sm font-bold transition-colors duration-100',
                      'focus-visible:outline-[3px] focus-visible:outline-gold focus-visible:outline-offset-2',
                      active
                        ? 'bg-paper/12 text-gold'
                        : 'text-cream/75 hover:bg-paper/10 hover:text-paper',
                    )}
                  >
                    <Icon className="size-4" />
                    {item.label}
                  </button>
                )
              })}
            </nav>
          </div>

          <div className="flex items-center gap-2.5 sm:gap-3">
            <button
              type="button"
              onClick={() => onNavigate('mcp')}
              title="MCP Streamable HTTP endpoint active"
              className="hidden cursor-pointer items-center gap-1.5 rounded-pill bg-cream/12 px-2.5 py-1 text-label uppercase text-cream hover:bg-cream/20 focus-visible:outline-[3px] focus-visible:outline-gold focus-visible:outline-offset-2 md:inline-flex"
            >
              <span className="size-2 rounded-pill bg-green-soft" />
              MCP Live
            </button>
            <span className="hidden font-mono text-xs text-cream/65 lg:inline">{userEmail}</span>
            <button
              type="button"
              onClick={onLogout}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-control px-2.5 py-1.5 text-xs font-bold text-cream/80 hover:bg-paper/10 hover:text-paper focus-visible:outline-[3px] focus-visible:outline-gold focus-visible:outline-offset-2 sm:text-sm"
            >
              <LogOut className="size-4" />
              <span>Sign out</span>
            </button>
          </div>
        </div>

        {/* Compact mobile navigation row */}
        <nav
          aria-label="Primary mobile"
          className="flex items-center justify-around border-t border-cream/12 px-2 py-1.5 sm:hidden"
        >
          {navItems.map((item) => {
            const Icon = item.icon
            const active = activeTab === item.id
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigate(item.id)}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  'inline-flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-pill px-2.5 py-1.5 text-xs font-bold transition-colors duration-100',
                  'focus-visible:outline-[3px] focus-visible:outline-gold focus-visible:outline-offset-2',
                  active ? 'bg-paper/12 text-gold' : 'text-cream/75 hover:text-paper',
                )}
              >
                <Icon className="size-3.5" />
                {item.label}
              </button>
            )
          })}
        </nav>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-5 sm:px-6 sm:py-6">{children}</main>
    </div>
  )
}
