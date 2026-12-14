import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../auth/useAuth'
import { ConfirmDialog } from '../components/ConfirmDialog'
import { TaskListItem } from '../components/TaskListItem'
import { useToast } from '../components/useToast'
import { adminApi, taskApi, teamApi } from '../lib/api'
import type { Task, TaskPriority, TaskStatus, TeamUser } from '../lib/api'
import { apiErrorMessage } from '../lib/errors'

export function TasksPage() {
  const { user } = useAuth()
  const [tasks, setTasks] = useState<Task[]>([])
  const [users, setUsers] = useState<TeamUser[]>([])
  const [searchText, setSearchText] = useState('')
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState<TaskStatus | ''>('')
  const [priority, setPriority] = useState<TaskPriority | ''>('')
  const [page, setPage] = useState(1)
  const [total, setTotal] = useState(0)
  const [totalPages, setTotalPages] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [directoryError, setDirectoryError] = useState('')
  const [pendingDelete, setPendingDelete] = useState<Task | null>(null)
  const [deleting, setDeleting] = useState(false)
  const { showToast } = useToast()
  const limit = 10

  useEffect(() => {
    const timer = window.setTimeout(() => {
      const nextSearch = searchText.trim()
      if (nextSearch !== search) {
        setSearch(nextSearch)
        setLoading(true)
      }
    }, 250)
    return () => window.clearTimeout(timer)
  }, [search, searchText])

  const filters = useMemo(
    () => ({ search, status, priority, page, limit }),
    [search, status, priority, page],
  )

  const loadTasks = useCallback(async () => {
    try {
      const result = await taskApi.list(filters)
      setTasks(result.tasks)
      setTotal(result.pagination.total)
      setTotalPages(result.pagination.totalPages)
      setError('')
    } catch (requestError) {
      setError(apiErrorMessage(requestError, 'Unable to load tasks. Please try again.'))
    } finally {
      setLoading(false)
    }
  }, [filters])

  useEffect(() => {
    let active = true
    taskApi.list(filters)
      .then((result) => {
        if (active) {
          setTasks(result.tasks)
          setTotal(result.pagination.total)
          setTotalPages(result.pagination.totalPages)
          setError('')
        }
      })
      .catch((requestError: unknown) => {
        if (active) setError(apiErrorMessage(requestError, 'Unable to load tasks. Please try again.'))
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => { active = false }
  }, [filters])

  useEffect(() => {
    if (user?.role === 'MEMBER') {
      return
    }

    let active = true
    const request = user?.role === 'ADMIN' ? adminApi.listUsers() : teamApi.listUsers()
    request
      .then(({ users: listed }) => {
        if (active) {
          setUsers(listed)
          setDirectoryError('')
        }
      })
      .catch((requestError: unknown) => {
        if (active) setDirectoryError(apiErrorMessage(requestError, 'Unable to load team names.'))
      })
    return () => { active = false }
  }, [user?.role])

  function changeFilter(change: () => void) {
    change()
    setPage(1)
    setLoading(true)
    setError('')
  }

  async function confirmDelete() {
    if (!pendingDelete) return
    setLoading(true)
    setDeleting(true)
    try {
      await taskApi.remove(pendingDelete.id)
      setPendingDelete(null)
      showToast('Task deleted.')
      if (tasks.length === 1 && page > 1) setPage((current) => current - 1)
      else await loadTasks()
    } catch (requestError) {
      setLoading(false)
      showToast(apiErrorMessage(requestError, 'Could not delete this task.'), 'error')
    } finally {
      setDeleting(false)
    }
  }

  function updateTask(updatedTask: Task) {
    const noLongerMatches =
      (status && status !== updatedTask.status) ||
      (priority && priority !== updatedTask.priority)
    if (noLongerMatches) {
      void loadTasks()
      return
    }
    setTasks((current) => current.map((task) => task.id === updatedTask.id ? updatedTask : task))
  }

  const start = total ? (page - 1) * limit + 1 : 0
  const end = Math.min(page * limit, total)
  const role = user?.role ?? 'MEMBER'
  const byId = new Map(users.map((item) => [item.id, item]))
  const heading = role === 'ADMIN' ? 'All Tasks' : role === 'MANAGER' ? 'Team Tasks' : 'My Assigned Tasks'

  return (
    <div className="space-y-7">
      <section className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p className="text-sm font-medium text-accent">Stay on top of it</p>
          <h2 className="mt-1 text-2xl font-semibold tracking-tight text-slate-900">{heading}</h2>
          <p className="mt-2 text-sm text-slate-500">
            {role === 'MEMBER' ? 'Review your assigned work and update its status.' : 'Search, filter, and manage team work.'}
          </p>
        </div>
        {role !== 'MEMBER' && <Link to="/tasks/new" className="primary-button self-start sm:self-auto"><span className="text-lg leading-none">+</span> Create task</Link>}
      </section>

      {directoryError && role !== 'MEMBER' && <p role="alert" className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">{directoryError} Creator and assignee names may be unavailable.</p>}

      <section className="rounded-2xl border border-slate-200/80 bg-surface shadow-sm shadow-slate-200/30">
        <div className="flex flex-col gap-3 border-b border-slate-100 p-4 sm:flex-row sm:items-center sm:p-5">
          <label className="relative min-w-0 flex-1">
            <span className="sr-only">Search tasks</span>
            <svg aria-hidden="true" className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" fill="none" viewBox="0 0 24 24">
              <circle cx="11" cy="11" r="7" stroke="currentColor" strokeWidth="1.8" />
              <path d="m16 16 4 4" stroke="currentColor" strokeLinecap="round" strokeWidth="1.8" />
            </svg>
            <input value={searchText} onChange={(event) => changeFilter(() => setSearchText(event.target.value))} className="form-input search-input" placeholder="Search task titles..." />
          </label>
          <div className="grid grid-cols-2 gap-2 sm:flex">
            <label>
              <span className="sr-only">Filter by status</span>
              <select value={status} onChange={(event) => changeFilter(() => setStatus(event.target.value as TaskStatus | ''))} className="filter-select">
                <option value="">All statuses</option><option value="TODO">To do</option><option value="IN_PROGRESS">In progress</option><option value="COMPLETED">Completed</option>
              </select>
            </label>
            <label>
              <span className="sr-only">Filter by priority</span>
              <select value={priority} onChange={(event) => changeFilter(() => setPriority(event.target.value as TaskPriority | ''))} className="filter-select">
                <option value="">All priorities</option><option value="LOW">Low priority</option><option value="MEDIUM">Medium priority</option><option value="HIGH">High priority</option>
              </select>
            </label>
          </div>
        </div>

        <div className="hidden grid-cols-[minmax(0,1.5fr)_minmax(130px,0.65fr)_minmax(100px,0.6fr)_minmax(130px,0.8fr)_auto] items-center gap-3 border-b border-slate-100 bg-slate-50/80 px-5 py-3 text-[10px] font-bold uppercase tracking-[0.12em] text-slate-400 lg:grid">
          <span>Task &amp; ownership</span>
          <span>Status</span>
          <span>Priority</span>
          <span>Due date</span>
          <span className="text-right">Actions</span>
        </div>

        {error ? (
          <div role="alert" className="px-5 py-12 text-center">
            <p className="text-sm font-medium text-rose-700">{error}</p>
            <button type="button" onClick={() => { setLoading(true); void loadTasks() }} className="mt-3 text-xs font-semibold text-accent hover:underline">Try again</button>
          </div>
        ) : loading ? (
          <div className="space-y-3 p-5">{[1, 2, 3].map((item) => <div key={item} className="h-16 animate-pulse rounded-lg bg-slate-100" />)}</div>
        ) : tasks.length ? (
          <div>
            {tasks.map((task) => {
              const canManage = role === 'ADMIN' || (role === 'MANAGER' && task.createdById === user?.id)
              return (
                <TaskListItem
                  key={task.id}
                  task={task}
                  role={role}
                  canManage={canManage}
                  creatorName={byId.get(task.createdById)?.name}
                  assigneeName={byId.get(task.assigneeId)?.name}
                  onChange={updateTask}
                  onDelete={canManage ? (selectedTask) => setPendingDelete(selectedTask) : undefined}
                />
              )
            })}
          </div>
        ) : (
          <div className="px-6 py-14 text-center">
            <h3 className="text-sm font-semibold text-slate-800">{search || status || priority ? 'No matching tasks' : 'No tasks yet'}</h3>
            <p className="mt-1 text-xs text-slate-500">
              {search || status || priority ? 'Try adjusting your search or filters.' : role === 'MEMBER' ? 'Tasks assigned to you will appear here.' : 'Create the first task to get started.'}
            </p>
            {role !== 'MEMBER' && <Link to="/tasks/new" className="mt-4 inline-flex text-xs font-semibold text-accent hover:underline">Create a task</Link>}
          </div>
        )}

        {!error && total > 0 && (
          <div className="flex flex-col gap-3 border-t border-slate-100 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-5">
            <p className="text-xs text-slate-400">Showing <span className="font-semibold text-slate-600">{start}–{end}</span> of <span className="font-semibold text-slate-600">{total}</span> tasks</p>
            <div className="flex items-center gap-2">
              <button type="button" disabled={page <= 1 || loading} onClick={() => { setLoading(true); setPage((current) => current - 1) }} className="secondary-button px-3 py-1.5 text-xs">Previous</button>
              <span className="px-1 text-xs text-slate-500">{page} / {totalPages}</span>
              <button type="button" disabled={page >= totalPages || loading} onClick={() => { setLoading(true); setPage((current) => current + 1) }} className="secondary-button px-3 py-1.5 text-xs">Next</button>
            </div>
          </div>
        )}
      </section>
      <ConfirmDialog
        open={Boolean(pendingDelete)}
        title="Delete this task?"
        description={pendingDelete ? `"${pendingDelete.title}" will be permanently deleted. This action cannot be undone.` : ''}
        confirmLabel="Delete task"
        pendingLabel="Deleting…"
        pending={deleting}
        onCancel={() => setPendingDelete(null)}
        onConfirm={() => void confirmDelete()}
      />
    </div>
  )
}
