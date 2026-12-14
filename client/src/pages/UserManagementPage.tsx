import { useCallback, useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { useAuth } from '../auth/useAuth'
import { adminApi } from '../lib/api'
import type { User, UserRole } from '../lib/api'
import { apiErrorMessage } from '../lib/errors'

function formatDate(value: string) {
  return new Intl.DateTimeFormat(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(new Date(value))
}

function CreateUserForm({
  onRefresh,
  onSuccess,
  onSubmittingChange,
}: {
  onRefresh: () => Promise<void>
  onSuccess: (message: string) => void
  onSubmittingChange: (submitting: boolean) => void
}) {
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [role, setRole] = useState<'MANAGER' | 'MEMBER'>('MEMBER')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSubmitting(true)
    onSubmittingChange(true)
    setError('')

    try {
      const { user } = await adminApi.createUser(role, { name: name.trim(), email: email.trim(), password })
      setName('')
      setEmail('')
      setPassword('')
      setRole('MEMBER')
      await onRefresh()
      onSuccess(`${user.name} was added as a ${role.toLowerCase()}.`)
    } catch (requestError) {
      setError(apiErrorMessage(requestError, 'Unable to create the account.'))
    } finally {
      setSubmitting(false)
      onSubmittingChange(false)
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <label className="block">
        <span className="mb-1.5 block text-xs font-semibold text-slate-700">Full Name</span>
        <input required maxLength={100} value={name} onChange={(event) => setName(event.target.value)} className="form-input" />
      </label>
      <label className="block">
        <span className="mb-1.5 block text-xs font-semibold text-slate-700">Email</span>
        <input type="email" required maxLength={254} value={email} onChange={(event) => setEmail(event.target.value)} className="form-input" />
      </label>
      <label className="block">
        <span className="mb-1.5 block text-xs font-semibold text-slate-700">Initial password</span>
        <input type="password" required minLength={8} maxLength={128} value={password} onChange={(event) => setPassword(event.target.value)} className="form-input" />
      </label>
      <label className="block">
        <span className="mb-1.5 block text-xs font-semibold text-slate-700">Role</span>
        <select required value={role} onChange={(event) => setRole(event.target.value as 'MANAGER' | 'MEMBER')} className="form-input">
          <option value="MANAGER">Manager</option>
          <option value="MEMBER">Member</option>
        </select>
      </label>
      {error && <p role="alert" className="text-sm text-rose-700">{error}</p>}
      <button type="submit" disabled={submitting} className="primary-button w-full">
        {submitting ? 'Creating…' : 'Create User'}
      </button>
    </form>
  )
}

function CreateUserModal({
  open,
  onClose,
  onRefresh,
  onSuccess,
}: {
  open: boolean
  onClose: () => void
  onRefresh: () => Promise<void>
  onSuccess: (message: string) => void
}) {
  const dialogRef = useRef<HTMLDivElement>(null)
  const closeButtonRef = useRef<HTMLButtonElement>(null)
  const [submitting, setSubmitting] = useState(false)

  useEffect(() => {
    if (!open) return

    const previouslyFocused = document.activeElement as HTMLElement | null
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    closeButtonRef.current?.focus()

    function handleDocumentKeyDown(event: globalThis.KeyboardEvent) {
      if (event.key === 'Escape' && !submitting) {
        event.preventDefault()
        onClose()
        return
      }

      if (event.key !== 'Tab' || !dialogRef.current) return
      const focusable = dialogRef.current.querySelectorAll<HTMLElement>(
        'button:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])',
      )
      if (!focusable.length) return
      const first = focusable[0]
      const last = focusable[focusable.length - 1]

      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first.focus()
      }
    }

    document.addEventListener('keydown', handleDocumentKeyDown)
    return () => {
      document.removeEventListener('keydown', handleDocumentKeyDown)
      document.body.style.overflow = previousOverflow
      previouslyFocused?.focus()
    }
  }, [open, onClose, submitting])

  if (!open) return null

  return (
    <div
      data-testid="create-user-modal-backdrop"
      className="fixed inset-0 z-[60] grid place-items-center overflow-y-auto bg-slate-950/60 p-4 backdrop-blur-sm"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !submitting) onClose()
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="create-user-title"
        aria-describedby="create-user-description"
        className="w-full max-w-lg rounded-2xl border border-slate-200 bg-surface p-5 shadow-2xl sm:p-6"
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 id="create-user-title" className="text-lg font-semibold tracking-tight text-slate-900">
              Create User
            </h2>
            <p id="create-user-description" className="mt-1 text-sm text-slate-500">
              Add a Manager or Member account to your team.
            </p>
          </div>
          <button
            ref={closeButtonRef}
            type="button"
            aria-label="Close create user dialog"
            disabled={submitting}
            onClick={onClose}
            className="icon-button min-h-9 px-2.5"
          >
            <svg aria-hidden="true" className="h-4 w-4" fill="none" viewBox="0 0 24 24">
              <path d="M6 6 18 18M18 6 6 18" stroke="currentColor" strokeLinecap="round" strokeWidth="1.8" />
            </svg>
          </button>
        </div>
        <div className="mt-5">
          <CreateUserForm
            onRefresh={onRefresh}
            onSuccess={onSuccess}
            onSubmittingChange={setSubmitting}
          />
        </div>
      </div>
    </div>
  )
}

function UserRoleEditor({
  user,
  onChange,
}: {
  user: User
  onChange: (user: User) => void
}) {
  const [role, setRole] = useState<UserRole>(user.role)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  async function saveRole() {
    setSaving(true)
    setError('')
    try {
      const { user: updated } = await adminApi.changeRole(user.id, role)
      onChange(updated)
    } catch (requestError) {
      setError(apiErrorMessage(requestError, 'Unable to change this role.'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
      <label className="sr-only" htmlFor={`role-${user.id}`}>Role for {user.name}</label>
      <select id={`role-${user.id}`} value={role} onChange={(event) => setRole(event.target.value as UserRole)} className="filter-select">
        <option value="ADMIN">Admin</option>
        <option value="MANAGER">Manager</option>
        <option value="MEMBER">Member</option>
      </select>
      <button type="button" disabled={saving || role === user.role} onClick={() => void saveRole()} className="secondary-button justify-center">
        {saving ? 'Saving…' : 'Save role'}
      </button>
      {error && <span role="alert" className="text-xs text-rose-700">{error}</span>}
    </div>
  )
}

export function UserManagementPage() {
  const { user: currentUser, refreshUser } = useAuth()
  const [users, setUsers] = useState<User[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [refreshing, setRefreshing] = useState(false)
  const [createModalOpen, setCreateModalOpen] = useState(false)
  const [success, setSuccess] = useState('')
  const closeCreateModal = useCallback(() => setCreateModalOpen(false), [])

  const loadUsers = useCallback(async () => {
    setRefreshing(true)
    try {
      const { users: listed } = await adminApi.listUsers()
      setUsers(listed)
      setError('')
    } catch (requestError) {
      setError(apiErrorMessage(requestError, 'Unable to load users.'))
    } finally {
      setLoading(false)
      setRefreshing(false)
    }
  }, [])

  useEffect(() => {
    let active = true
    adminApi.listUsers()
      .then(({ users: listed }) => {
        if (active) {
          setUsers(listed)
          setError('')
        }
      })
      .catch((requestError: unknown) => {
        if (active) setError(apiErrorMessage(requestError, 'Unable to load users.'))
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => { active = false }
  }, [])

  async function updateUser(updated: User) {
    setUsers((current) => current.map((item) => item.id === updated.id ? updated : item))
    if (updated.id === currentUser?.id) {
      try {
        await refreshUser()
      } catch {
        setError('The role changed, but your session could not be refreshed. Sign in again if needed.')
      }
    }
  }

  return (
    <div className="space-y-7">
      <section className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p className="text-sm font-medium text-accent">Team administration</p>
          <h2 className="mt-1 text-2xl font-semibold tracking-tight text-slate-900">User Management</h2>
          <p className="mt-2 text-sm text-slate-500">Create team accounts and manage access roles.</p>
        </div>
        <button type="button" onClick={() => { setSuccess(''); setCreateModalOpen(true) }} className="primary-button self-start sm:self-auto">
          <span aria-hidden="true" className="text-lg leading-none">+</span>
          Create User
        </button>
      </section>

      {success && <p role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-700">{success}</p>}

      <section className="overflow-hidden rounded-2xl border border-slate-200/80 bg-surface shadow-sm">
        <div className="border-b border-slate-100 px-5 py-4">
          <h3 className="text-sm font-semibold text-slate-900">Team accounts</h3>
          <p className="mt-1 text-xs text-slate-500">{refreshing ? 'Refreshing accounts…' : `${users.length} accounts`}</p>
        </div>
        {error && <p role="alert" className="m-4 rounded-lg bg-rose-50 p-3 text-sm text-rose-700">{error}</p>}
        {loading ? (
          <div className="space-y-3 p-5">{[1, 2, 3].map((item) => <div key={item} className="h-14 animate-pulse rounded-lg bg-slate-100" />)}</div>
        ) : users.length ? (
          <div className="divide-y divide-slate-100">
            {users.map((item) => (
              <article key={`${item.id}-${item.role}`} className="grid gap-3 px-5 py-4 lg:grid-cols-[minmax(0,1fr)_minmax(200px,auto)] lg:items-center">
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-slate-800">{item.name}</p>
                  <p className="mt-1 truncate text-xs text-slate-500">{item.email}</p>
                  <p className="mt-1 text-[11px] text-slate-400">Created {formatDate(item.createdAt)}</p>
                </div>
                <UserRoleEditor user={item} onChange={(updated) => void updateUser(updated)} />
              </article>
            ))}
          </div>
        ) : (
          <p className="px-5 py-10 text-center text-sm text-slate-500">No team accounts found.</p>
        )}
      </section>
      <CreateUserModal
        open={createModalOpen}
        onClose={closeCreateModal}
        onRefresh={loadUsers}
        onSuccess={(message) => {
          setSuccess(message)
          setCreateModalOpen(false)
        }}
      />
    </div>
  )
}
