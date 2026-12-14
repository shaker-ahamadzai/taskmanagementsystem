import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useAuth } from '../auth/useAuth'
import { ConfirmDialog } from '../components/ConfirmDialog'
import { PriorityLabel, StatusBadge } from '../components/TaskBadges'
import { StatusSelect } from '../components/StatusControl'
import { useToast } from '../components/useToast'
import { taskApi, teamApi } from '../lib/api'
import type { Task, TaskStatus, TeamUser } from '../lib/api'
import { apiErrorMessage } from '../lib/errors'

function formatDate(value: string | null) {
  if (!value) return 'No due date'
  return new Intl.DateTimeFormat(undefined, { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' }).format(new Date(value))
}

export function TaskDetailPage() {
  const { id = '' } = useParams()
  const { user } = useAuth()
  const { showToast } = useToast()
  const navigate = useNavigate()
  const [task, setTask] = useState<Task | null>(null)
  const [users, setUsers] = useState<TeamUser[]>([])
  const [status, setStatus] = useState<TaskStatus>('TODO')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [directoryError, setDirectoryError] = useState('')
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false)
  const [deleting, setDeleting] = useState(false)

  useEffect(() => {
    let active = true
    const directoryRequest = user?.role === 'MEMBER'
      ? Promise.resolve({ users: [] as TeamUser[] })
      : teamApi.listUsers().catch((requestError: unknown) => {
        if (active) setDirectoryError(apiErrorMessage(requestError, 'Unable to load team member names.'))
        return { users: [] as TeamUser[] }
      })

    Promise.all([taskApi.get(id), directoryRequest])
      .then(([taskResult, directory]) => {
        if (!active) return
        setTask(taskResult.task)
        setStatus(taskResult.task.status)
        setUsers(directory.users)
      })
      .catch((requestError: unknown) => {
        if (active) setError(apiErrorMessage(requestError, 'Unable to load this task.'))
      })
      .finally(() => {
        if (active) setLoading(false)
      })

    return () => { active = false }
  }, [id, user?.role])

  const canManage = Boolean(task && user && (
    user.role === 'ADMIN' ||
    (user.role === 'MANAGER' && task.createdById === user.id)
  ))

  async function saveStatus() {
    if (!task || status === task.status) return
    setSaving(true)
    setError('')
    try {
      const { task: updated } = await taskApi.update(task.id, { status })
      setTask(updated)
      showToast('Task status updated.')
    } catch (requestError) {
      setError(apiErrorMessage(requestError, 'Unable to update the task status.'))
    } finally {
      setSaving(false)
    }
  }

  async function confirmDelete() {
    if (!task) return
    setDeleting(true)
    try {
      await taskApi.remove(task.id)
      showToast('Task deleted.')
      navigate('/tasks', { replace: true })
    } catch (requestError) {
      setError(apiErrorMessage(requestError, 'Unable to delete this task.'))
    } finally {
      setDeleting(false)
      setConfirmDeleteOpen(false)
    }
  }

  if (loading) return <div className="h-80 animate-pulse rounded-2xl bg-surface shadow-sm" />
  if (error && !task) {
    return <section className="rounded-2xl border border-slate-200 bg-surface p-8 text-center"><p role="alert" className="text-sm text-rose-700">{error}</p><Link to="/tasks" className="mt-4 inline-flex text-sm font-semibold text-accent">Back to tasks</Link></section>
  }
  if (!task) return null

  const byId = new Map(users.map((item) => [item.id, item]))
  const creator = byId.get(task.createdById)
  const assignee = byId.get(task.assigneeId)

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <section>
        <Link to="/tasks" className="text-xs font-semibold text-slate-400 hover:text-accent">← Back to tasks</Link>
        <div className="mt-3 flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="text-2xl font-semibold tracking-tight text-slate-900">{task.title}</h2>
            <p className="mt-2 text-sm text-slate-500">Task details and current progress.</p>
          </div>
          <div className="flex gap-2">
            {canManage && <Link to={`/tasks/${task.id}/edit`} className="secondary-button">Edit task</Link>}
            {canManage && <button type="button" onClick={() => setConfirmDeleteOpen(true)} className="secondary-button border-rose-200 text-rose-600 hover:bg-rose-50">Delete</button>}
          </div>
        </div>
      </section>

      <section className="space-y-6 rounded-2xl border border-slate-200/80 bg-surface p-5 shadow-sm sm:p-8">
        {directoryError && user?.role !== 'MEMBER' && <p role="alert" className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 text-sm text-amber-800">{directoryError} Creator and assignee names may be unavailable.</p>}
        <div className="flex flex-wrap gap-3">
          <StatusBadge status={task.status} />
          <PriorityLabel priority={task.priority} />
        </div>
        <div>
          <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-400">Description</h3>
          <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-slate-700">{task.description || 'No description provided.'}</p>
        </div>
        <dl className="grid gap-4 border-t border-slate-100 pt-5 sm:grid-cols-2">
          <div><dt className="text-xs font-medium text-slate-400">Due date</dt><dd className="mt-1 text-sm font-medium text-slate-700">{formatDate(task.dueDate)}</dd></div>
          {user?.role !== 'MEMBER' && (
            <>
              <div><dt className="text-xs font-medium text-slate-400">Created by</dt><dd className="mt-1 text-sm font-medium text-slate-700">{creator?.name ?? 'Unknown team member'}</dd></div>
              <div><dt className="text-xs font-medium text-slate-400">Assigned to</dt><dd className="mt-1 text-sm font-medium text-slate-700">{assignee?.name ?? 'Unknown team member'}</dd></div>
            </>
          )}
          <div><dt className="text-xs font-medium text-slate-400">Last updated</dt><dd className="mt-1 text-sm font-medium text-slate-700">{formatDate(task.updatedAt)}</dd></div>
        </dl>
        {user?.role === 'MEMBER' && (
          <div className="flex flex-col gap-3 border-t border-slate-100 pt-5 sm:flex-row sm:items-end">
            <label className="block flex-1">
              <span className="mb-1.5 block text-xs font-semibold text-slate-700">Update status</span>
              <StatusSelect
                label={`Status for ${task.title}`}
                status={status}
                disabled={saving}
                onChange={setStatus}
              />
            </label>
            <button type="button" disabled={saving || status === task.status} onClick={() => void saveStatus()} className="primary-button justify-center">
              {saving ? 'Saving…' : 'Save status'}
            </button>
          </div>
        )}
        {error && <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2.5 text-sm text-rose-700">{error}</p>}
        {user?.role === 'MANAGER' && !canManage && <p className="text-xs text-slate-400">You can edit or delete only tasks you created.</p>}
      </section>
      <ConfirmDialog
        open={confirmDeleteOpen}
        title="Delete this task?"
        description={`"${task.title}" will be permanently deleted. This action cannot be undone.`}
        confirmLabel="Delete task"
        pendingLabel="Deleting…"
        pending={deleting}
        onCancel={() => setConfirmDeleteOpen(false)}
        onConfirm={() => void confirmDelete()}
      />
    </div>
  )
}
