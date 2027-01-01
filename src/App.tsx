import { useCallback, useEffect, useState } from 'react'
import { AppShell, type NavTab } from './components/AppShell'
import { Spinner, type ToastItem, ToastStack } from './components/ui'
import { api, type AuthUser } from './lib/api'
import { DeskPage } from './pages/DeskPage'
import { LoginPage } from './pages/LoginPage'
import { McpPage } from './pages/McpPage'
import { SettingsPage } from './pages/SettingsPage'

function tabFromPath(pathname: string): NavTab {
  if (pathname.startsWith('/mcp')) return 'mcp'
  if (pathname.startsWith('/settings')) return 'settings'
  return 'desk'
}

export function App() {
  const [user, setUser] = useState<AuthUser | null>(null)
  const [checkingAuth, setCheckingAuth] = useState(true)
  const [activeTab, setActiveTab] = useState<NavTab>(() => tabFromPath(window.location.pathname))
  const [toasts, setToasts] = useState<ToastItem[]>([])

  const pushToast = useCallback(
    (toast: Omit<ToastItem, 'id'>) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
      setToasts((prev) => [...prev.slice(-3), { ...toast, id }])
      const duration = toast.actionLabel ? 8000 : 3800
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((item) => item.id !== id))
      }, duration)
    },
    [],
  )

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((item) => item.id !== id))
  }, [])

  useEffect(() => {
    let active = true
    api.auth
      .me()
      .then((res) => {
        if (active && res.authenticated) setUser(res.user)
      })
      .catch(() => {
        if (active) setUser(null)
      })
      .finally(() => {
        if (active) setCheckingAuth(false)
      })
    return () => {
      active = false
    }
  }, [])

  useEffect(() => {
    const onPop = () => setActiveTab(tabFromPath(window.location.pathname))
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [])

  const navigate = (tab: NavTab) => {
    setActiveTab(tab)
    const nextPath = tab === 'desk' ? '/' : `/${tab}`
    if (window.location.pathname !== nextPath) {
      window.history.pushState(null, '', nextPath)
    }
  }

  const handleLogout = async () => {
    try {
      await api.auth.logout()
    } finally {
      setUser(null)
    }
  }

  if (checkingAuth) {
    return (
      <div className="grid min-h-screen place-items-center bg-cream text-ink">
        <div className="flex flex-col items-center gap-3">
          <Spinner className="size-7" />
          <p className="font-mono text-xs text-ink/65">Opening Inkspike...</p>
        </div>
      </div>
    )
  }

  if (!user) {
    return <LoginPage onLoggedIn={(u) => setUser(u)} />
  }

  return (
    <>
      <AppShell
        activeTab={activeTab}
        onNavigate={navigate}
        userEmail={user.email}
        onLogout={() => void handleLogout()}
      >
        {activeTab === 'desk' && <DeskPage onToast={pushToast} />}
        {activeTab === 'mcp' && <McpPage onToast={pushToast} />}
        {activeTab === 'settings' && <SettingsPage userEmail={user.email} onToast={pushToast} />}
      </AppShell>
      <ToastStack toasts={toasts} onDismiss={dismissToast} />
    </>
  )
}
