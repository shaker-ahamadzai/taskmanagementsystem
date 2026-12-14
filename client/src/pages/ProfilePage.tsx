import { useAuth } from '../auth/useAuth'
import { useToast } from '../components/useToast'
import { useNavigate } from 'react-router-dom'

function formatDate(value: string) {
  return new Intl.DateTimeFormat(undefined, {
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  }).format(new Date(value))
}

export function ProfilePage() {
  const { user, logout } = useAuth()
  const { showToast } = useToast()
  const navigate = useNavigate()

  async function handleLogout() {
    try {
      await logout()
      navigate('/login', { replace: true })
    } catch {
      showToast('Could not sign out. Please try again.', 'error')
    }
  }

  if (!user) return null

  return (
    <div className="mx-auto max-w-3xl space-y-7">
      <section>
        <p className="text-sm font-medium text-accent">Your account</p>
        <h2 className="mt-1 text-2xl font-semibold tracking-tight text-slate-900">Profile</h2>
        <p className="mt-2 text-sm text-slate-500">Basic information for your workspace.</p>
      </section>

      <section className="overflow-hidden rounded-2xl border border-slate-200/80 bg-surface shadow-sm">
        <div className="flex flex-col items-center gap-4 border-b border-slate-100 bg-slate-50/70 px-6 py-8 sm:flex-row sm:px-8">
          <span className="grid h-16 w-16 place-items-center rounded-2xl bg-indigo-100 text-lg font-semibold uppercase text-accent-hover">
            {user.name.slice(0, 2)}
          </span>
          <div className="text-center sm:text-left">
            <h3 className="text-lg font-semibold text-slate-900">{user.name}</h3>
            <p className="mt-1 text-sm text-slate-500">{user.email}</p>
          </div>
        </div>
        <dl className="divide-y divide-slate-100 px-6 sm:px-8">
          <div className="flex flex-col gap-1 py-5 sm:flex-row sm:items-center sm:justify-between">
            <dt className="text-xs font-medium text-slate-500">Name</dt>
            <dd className="text-sm font-medium text-slate-800">{user.name}</dd>
          </div>
          <div className="flex flex-col gap-1 py-5 sm:flex-row sm:items-center sm:justify-between">
            <dt className="text-xs font-medium text-slate-500">Email</dt>
            <dd className="text-sm font-medium text-slate-800">{user.email}</dd>
          </div>
          <div className="flex flex-col gap-1 py-5 sm:flex-row sm:items-center sm:justify-between">
            <dt className="text-xs font-medium text-slate-500">Role</dt>
            <dd className="text-sm font-medium text-slate-800">{user.role.charAt(0) + user.role.slice(1).toLowerCase()}</dd>
          </div>
          <div className="flex flex-col gap-1 py-5 sm:flex-row sm:items-center sm:justify-between">
            <dt className="text-xs font-medium text-slate-500">Member since</dt>
            <dd className="text-sm font-medium text-slate-800">{formatDate(user.createdAt)}</dd>
          </div>
        </dl>
        <div className="border-t border-slate-100 px-6 py-5 sm:px-8">
          <button
            type="button"
            onClick={() => void handleLogout()}
            className="secondary-button border-rose-200 text-rose-600 hover:bg-rose-50"
          >
            Sign out
          </button>
        </div>
      </section>
    </div>
  )
}
