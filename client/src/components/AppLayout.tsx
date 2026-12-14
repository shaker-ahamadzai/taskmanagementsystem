import { useState } from 'react'
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../auth/useAuth'
import { useToast } from './useToast'
import { ThemeToggle } from './ThemeToggle'

type IconName = 'dashboard' | 'tasks' | 'plus' | 'profile' | 'users' | 'logout' | 'menu' | 'close'

function userWorkspaceLabel(pathname: string) {
  return pathname.startsWith('/users') ? 'Team administration' : 'Private workspace'
}

function Icon({ name, className = 'h-5 w-5' }: { name: IconName; className?: string }) {
  const paths: Record<IconName, string> = {
    dashboard: 'M3 3h7v7H3z M14 3h7v4h-7z M14 10h7v11h-7z M3 13h7v8H3z',
    tasks: 'M9 6h11 M9 12h11 M9 18h11 M4 6h.01 M4 12h.01 M4 18h.01',
    plus: 'M12 5v14 M5 12h14',
    profile: 'M20 21a8 8 0 0 0-16 0 M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z',
    users: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2 M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z M20 8v6 M23 11h-6',
    logout: 'M10 17l5-5-5-5 M15 12H3 M12 3h6a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-6',
    menu: 'M4 6h16 M4 12h16 M4 18h16',
    close: 'M18 6 6 18 M6 6l12 12',
  }

  return (
    <svg
      aria-hidden="true"
      className={className}
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth="1.8"
      viewBox="0 0 24 24"
    >
      <path d={paths[name]} />
    </svg>
  )
}

function SidebarContent({ onNavigate }: { onNavigate?: () => void }) {
  const { user, logout } = useAuth()
  const { showToast } = useToast()
  const navigate = useNavigate()
  const [loggingOut, setLoggingOut] = useState(false)
  const navigation = [
    { to: '/', label: 'Dashboard', icon: 'dashboard' as const, end: true },
    {
      to: '/tasks',
      label:
        user?.role === 'ADMIN'
          ? 'All Tasks'
          : user?.role === 'MANAGER'
            ? 'Team Tasks'
            : 'My Assigned Tasks',
      icon: 'tasks' as const,
      end: false,
    },
    ...(user?.role === 'ADMIN'
      ? [{ to: '/users', label: 'User Management', icon: 'users' as const, end: false }]
      : []),
    ...(user?.role === 'ADMIN' || user?.role === 'MANAGER'
      ? [{ to: '/tasks/new', label: 'Create Task', icon: 'plus' as const, end: false }]
      : []),
  ]

  async function handleLogout() {
    setLoggingOut(true)

    try {
      await logout()
      navigate('/login', { replace: true })
    } catch {
      showToast('Could not sign out. Please try again.', 'error')
    } finally {
      setLoggingOut(false)
    }
  }

  return (
    <>
      <div className="flex h-[76px] items-center gap-3 border-b border-white/10 px-6">
        <div className="grid h-9 w-9 place-items-center rounded-xl bg-indigo-500 text-white shadow-lg shadow-indigo-950/40">
          <svg aria-hidden="true" className="h-5 w-5" fill="none" viewBox="0 0 24 24">
            <path
              d="m6 12 4 4 8-9"
              stroke="currentColor"
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth="2.4"
            />
          </svg>
        </div>
        <span className="text-[17px] font-semibold tracking-tight text-white">Daymark</span>
      </div>

      <div className="px-4 pt-7">
        <p className="mb-3 px-3 text-[10px] font-bold uppercase tracking-[0.16em] text-slate-500">
          Workspace
        </p>
        <nav aria-label="Main navigation" className="space-y-1">
          {navigation.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              onClick={onNavigate}
              className={({ isActive }) =>
                `flex items-center gap-3 rounded-lg px-3 py-2.5 text-[13px] font-medium transition ${
                  isActive
                    ? 'bg-white/10 text-white'
                    : 'text-sidebar-muted hover:bg-white/5 hover:text-sidebar-hover'
                }`
              }
            >
              <Icon name={item.icon} className="h-[18px] w-[18px]" />
              {item.label}
            </NavLink>
          ))}
        </nav>
      </div>

      <div className="mt-auto border-t border-white/10 p-4">
        <NavLink
          to="/profile"
          onClick={onNavigate}
          className={({ isActive }) =>
            `mb-2 flex items-center gap-3 rounded-lg p-2 transition ${
              isActive ? 'bg-white/10' : 'hover:bg-white/5'
            }`
          }
        >
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-indigo-400/20 text-xs font-semibold uppercase text-indigo-200">
            {user?.name.slice(0, 2) || 'U'}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-xs font-semibold text-sidebar-hover">
              {user?.name}
            </span>
            <span className="mt-0.5 block truncate text-[11px] text-slate-400">
              {user?.role} · {user?.email}
            </span>
          </span>
          <Icon name="profile" className="h-4 w-4 text-slate-500" />
        </NavLink>
        <button
          type="button"
          disabled={loggingOut}
          onClick={handleLogout}
          className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-xs font-medium text-sidebar-muted transition hover:bg-white/5 hover:text-sidebar-hover disabled:opacity-50"
        >
          <Icon name="logout" className="h-4 w-4" />
          {loggingOut ? 'Signing out…' : 'Sign out'}
        </button>
      </div>
    </>
  )
}

export function AppLayout() {
  const [mobileOpen, setMobileOpen] = useState(false)
  const location = useLocation()
  const pageTitle = location.pathname === '/'
    ? 'Dashboard'
    : location.pathname.startsWith('/tasks/new')
      ? 'Create task'
      : location.pathname.includes('/edit')
        ? 'Edit task'
        : location.pathname.startsWith('/users')
          ? 'User Management'
          : location.pathname.match(/^\/tasks\/[^/]+$/)
            ? 'Task Details'
            : location.pathname.startsWith('/tasks')
              ? 'Tasks'
              : 'Profile'

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-[248px] flex-col bg-slate-950 lg:flex">
        <SidebarContent />
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <button
            aria-label="Close navigation"
            className="absolute inset-0 bg-slate-950/50"
            onClick={() => setMobileOpen(false)}
          />
          <aside aria-label="Mobile navigation" className="relative flex h-full w-[min(290px,85vw)] flex-col bg-slate-950 shadow-2xl">
            <button
              type="button"
              aria-label="Close menu"
              onClick={() => setMobileOpen(false)}
              className="absolute right-4 top-6 z-10 rounded-md p-1 text-slate-400 hover:text-white"
            >
              <Icon name="close" />
            </button>
            <SidebarContent onNavigate={() => setMobileOpen(false)} />
          </aside>
        </div>
      )}

      <div className="lg:pl-[248px]">
        <header className="sticky top-0 z-20 flex h-[68px] items-center justify-between border-b border-slate-200/80 bg-surface/95 px-4 backdrop-blur sm:px-7 lg:px-10">
          <div className="flex items-center gap-3">
            <button
              type="button"
              aria-label="Open menu"
              onClick={() => setMobileOpen(true)}
              className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 lg:hidden"
            >
              <Icon name="menu" />
            </button>
            <div>
              <p className="text-[11px] font-medium text-slate-400">Workspace</p>
              <h1 className="text-sm font-semibold text-slate-800">{pageTitle}</h1>
            </div>
          </div>
          <div className="flex items-center gap-2.5">
            <div className="hidden items-center gap-2 rounded-full border border-slate-200 bg-surface px-3 py-1.5 sm:flex">
              <span className="h-2 w-2 rounded-full bg-indigo-500" />
              <span className="text-[11px] font-medium text-slate-500">{userWorkspaceLabel(location.pathname)}</span>
            </div>
            <ThemeToggle />
          </div>
        </header>

        <main className="mx-auto max-w-[1440px] px-4 py-7 sm:px-7 sm:py-9 lg:px-10 lg:py-10">
          <Outlet />
        </main>
      </div>
    </div>
  )
}
