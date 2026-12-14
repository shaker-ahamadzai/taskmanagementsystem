import { useEffect, useMemo, useState } from 'react'
import type { FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useAuth } from '../auth/useAuth'
import { StatusSelect } from '../components/StatusControl'
import { useToast } from '../components/useToast'
import { adminApi, taskApi, teamApi } from '../lib/api'
import type { Task, TaskPriority, TaskStatus, TeamUser } from '../lib/api'
import { apiErrorMessage } from '../lib/errors'

const initialForm = {
  title: '',
  description: '',
  status: 'TODO' as TaskStatus,
  priority: 'MEDIUM' as TaskPriority,
  dueDate: '',
  assigneeId: '',
}

export function TaskEditorPage() {
  const { id } = useParams()
  const { user } = useAuth()
  const navigate = useNavigate()
  const { showToast } = useToast()
  const [form, setForm] = useState(initialForm)
  const [task, setTask] = useState<Task | null>(null)
  const [users, setUsers] = useState<TeamUser[]>([])
  const [loaded, setLoaded] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    const userRequest = user?.role === 'ADMIN' ? adminApi.listUsers() : teamApi.listUsers()
    const taskRequest = id ? taskApi.get(id) : Promise.resolve(null)

    Promise.all([userRequest, taskRequest])
      .then(([directory, taskResult]) => {
        if (!active) return
        const directoryUsers = directory.users
        setUsers(directoryUsers)
        if (taskResult) {
          setTask(taskResult.task)
          const currentAssignee = directoryUsers.find((item) => item.id === taskResult.task.assigneeId)
          const assigneeId = user?.role === 'MANAGER' && currentAssignee?.role !== 'MEMBER'
            ? ''
            : taskResult.task.assigneeId
          setForm({
            title: taskResult.task.title,
            description: taskResult.task.description ?? '',
            status: taskResult.task.status,
            priority: taskResult.task.priority,
            dueDate: taskResult.task.dueDate?.slice(0, 10) ?? '',
            assigneeId,
          })
        }
      })
      .catch((requestError: unknown) => {
        if (active) setError(apiErrorMessage(requestError, 'Unable to load this task or assignee list.'))
      })
      .finally(() => {
        if (active) setLoaded(true)
      })

    return () => { active = false }
  }, [id, user?.role])

  const availableUsers = useMemo(
    () => user?.role === 'MANAGER' ? users.filter((item) => item.role === 'MEMBER') : users,
    [user?.role, users],
  )
  const canEdit = !id || Boolean(
    task && user && (user.role === 'ADMIN' || (user.role === 'MANAGER' && task.createdById === user.id)),
  )

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    if (!form.title.trim()) {
      setError('Please enter a task title.')
      return
    }
    if (!form.assigneeId) {
      setError('Choose an assignee before saving this task.')
      return
    }

    setSubmitting(true)
    const input = {
      title: form.title.trim(),
      description: form.description.trim() || null,
      status: form.status,
      priority: form.priority,
      dueDate: form.dueDate || null,
      assigneeId: form.assigneeId,
    }

    try {
      if (id) {
        await taskApi.update(id, input)
        showToast('Task changes saved.')
      } else {
        await taskApi.create(input)
        showToast('Task created.')
      }
      navigate('/tasks')
    } catch (requestError) {
      setError(apiErrorMessage(requestError, 'Unable to save this task. Please try again.'))
    } finally {
      setSubmitting(false)
    }
  }

  if (!loaded) return <div className="h-72 animate-pulse rounded-2xl bg-surface shadow-sm" />
  if (id && (!task || !canEdit)) {
    return (
      <section className="mx-auto max-w-2xl rounded-2xl border border-slate-200 bg-surface p-8 text-center shadow-sm">
        <p role="alert" className="text-sm text-rose-700">
          {error || 'You can edit only tasks you created.'}
        </p>
        <Link to="/tasks" className="mt-4 inline-flex text-sm font-semibold text-accent">Back to tasks</Link>
      </section>
    )
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <section>
        <Link to="/tasks" className="text-xs font-semibold text-slate-400 hover:text-accent">← Back to tasks</Link>
        <h2 className="mt-3 text-2xl font-semibold tracking-tight text-slate-900">{id ? 'Edit task' : 'Create a task'}</h2>
        <p className="mt-1 text-sm text-slate-500">{id ? 'Update the details and keep your work on track.' : 'Capture the next thing your team needs to do.'}</p>
      </section>

      <form onSubmit={handleSubmit} className="space-y-6 rounded-2xl border border-slate-200/80 bg-surface p-5 shadow-sm sm:p-8">
        <label className="block">
          <span className="mb-1.5 block text-xs font-semibold text-slate-700">Task title <span className="text-rose-500">*</span></span>
          <input required maxLength={200} autoFocus value={form.title} onChange={(event) => setForm((current) => ({ ...current, title: event.target.value }))} className="form-input" placeholder="e.g. Prepare project presentation" />
          <span className="mt-1 block text-right text-[11px] text-slate-400">{form.title.length}/200</span>
        </label>

        <label className="block">
          <span className="mb-1.5 block text-xs font-semibold text-slate-700">Description</span>
          <textarea rows={5} maxLength={5000} value={form.description} onChange={(event) => setForm((current) => ({ ...current, description: event.target.value }))} className="form-input min-h-32 resize-y" placeholder="Add a few details to help the assignee get started..." />
          <span className="mt-1 block text-right text-[11px] text-slate-400">{form.description.length}/5000</span>
        </label>

        <label className="block">
          <span className="mb-1.5 block text-xs font-semibold text-slate-700">Assignee <span className="text-rose-500">*</span></span>
          <select required value={form.assigneeId} onChange={(event) => setForm((current) => ({ ...current, assigneeId: event.target.value }))} className="form-input">
            <option value="">Choose an assignee</option>
            {availableUsers.map((item) => <option key={item.id} value={item.id}>{item.name} ({item.role.toLowerCase()})</option>)}
          </select>
          <span className="mt-1 block text-xs text-slate-400">
            {user?.role === 'MANAGER' ? 'Managers can assign tasks only to Members.' : 'Admins can assign tasks to any team account.'}
          </span>
          {!availableUsers.length && <span role="alert" className="mt-2 block text-xs text-rose-700">No eligible assignees are available. Add a user or change their role first.</span>}
        </label>

        <div className="grid gap-5 sm:grid-cols-3">
          <label className="block">
            <span className="mb-1.5 block text-xs font-semibold text-slate-700">Status</span>
            <StatusSelect
              label="Task status"
              status={form.status}
              onChange={(status) => setForm((current) => ({ ...current, status }))}
            />
          </label>
          <label className="block">
            <span className="mb-1.5 block text-xs font-semibold text-slate-700">Priority</span>
            <select value={form.priority} onChange={(event) => setForm((current) => ({ ...current, priority: event.target.value as TaskPriority }))} className="form-input">
              <option value="LOW">Low</option><option value="MEDIUM">Medium</option><option value="HIGH">High</option>
            </select>
          </label>
          <label className="block">
            <span className="mb-1.5 block text-xs font-semibold text-slate-700">Due date</span>
            <input type="date" value={form.dueDate} onChange={(event) => setForm((current) => ({ ...current, dueDate: event.target.value }))} className="form-input" />
          </label>
        </div>

        {error && <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2.5 text-sm text-rose-700">{error}</p>}

        <div className="flex flex-col-reverse gap-3 border-t border-slate-100 pt-5 sm:flex-row sm:justify-end">
          <Link to="/tasks" className="secondary-button justify-center">Cancel</Link>
          <button type="submit" disabled={submitting || !availableUsers.length} className="primary-button justify-center">
            {submitting ? 'Saving…' : id ? 'Save changes' : 'Create task'}
          </button>
        </div>
      </form>
    </div>
  )
}
