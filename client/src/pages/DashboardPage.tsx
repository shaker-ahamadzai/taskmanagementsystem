import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../auth/useAuth'
import { StatusBadge } from '../components/TaskBadges'
import { getAllTasks } from '../lib/api'
import type { Task } from '../lib/api'
import { apiErrorMessage } from '../lib/errors'

function greetingName(name: string): string {
  return name.trim().split(/\s+/)[0] || 'there'
}

function formatDate(value: string): string {
  return new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', year: 'numeric' }).format(new Date(value))
}

const today = new Date().toISOString().slice(0, 10)

export function DashboardPage() {
  const { user } = useAuth()
  const [tasks, setTasks] = useState<Task[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    getAllTasks()
      .then((loadedTasks) => {
        if (active) {
          setTasks(loadedTasks)
          setError('')
        }
      })
      .catch((requestError: unknown) => {
        if (active) setError(apiErrorMessage(requestError, 'Unable to load dashboard tasks.'))
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => { active = false }
  }, [])

  const completed = tasks.filter((task) => task.status === 'COMPLETED').length
  const inProgress = tasks.filter((task) => task.status === 'IN_PROGRESS').length
  const openTasks = tasks.filter((task) => task.status !== 'COMPLETED').length
  const overdue = tasks.filter((task) => task.status !== 'COMPLETED' && task.dueDate && task.dueDate.slice(0, 10) < today).length
  const completionRate = tasks.length ? Math.round((completed / tasks.length) * 100) : 0
  const recentTasks = [...tasks].sort((left, right) => right.createdAt.localeCompare(left.createdAt)).slice(0, 5)
  const role = user?.role ?? 'MEMBER'
  const scopeLabel = role === 'MEMBER' ? 'your assigned tasks' : 'the team tasks'
  const stats = [
    { label: role === 'MEMBER' ? 'Assigned to me' : 'Total team tasks', value: tasks.length, detail: 'In this workspace', accent: 'indigo' as const },
    { label: 'In progress', value: inProgress, detail: 'Currently moving forward', accent: 'blue' as const },
    { label: 'Open tasks', value: openTasks, detail: overdue ? `${overdue} past due` : 'No overdue tasks', accent: overdue ? 'rose' as const : 'amber' as const },
    { label: 'Completed', value: `${completionRate}%`, detail: `${completed} tasks completed`, accent: 'emerald' as const },
  ]

  return (
    <div className="space-y-8">
      <section className="flex flex-col justify-between gap-5 sm:flex-row sm:items-end">
        <div>
          <p className="text-sm font-medium text-accent">{role === 'MEMBER' ? 'Your workspace' : 'Team workspace'}</p>
          <h2 className="mt-1 text-2xl font-semibold tracking-tight text-slate-900 sm:text-[28px]">Good to see you, {greetingName(user?.name ?? '')}</h2>
          <p className="mt-2 text-sm text-slate-500">Here’s what’s happening with {scopeLabel}.</p>
        </div>
        {role !== 'MEMBER' && <Link to="/tasks/new" className="primary-button self-start sm:self-auto"><span className="text-lg leading-none">+</span> New task</Link>}
      </section>

      {error && (
        <section role="alert" className="flex flex-col justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 p-4 sm:flex-row sm:items-center">
          <p className="text-sm text-rose-700">{error}</p>
          <button type="button" onClick={() => { setLoading(true); setError(''); getAllTasks().then(setTasks).catch((requestError: unknown) => setError(apiErrorMessage(requestError, 'Unable to load dashboard tasks.'))).finally(() => setLoading(false)) }} className="text-left text-sm font-semibold text-rose-800 hover:underline">Try again</button>
        </section>
      )}

      <section aria-label="Task statistics" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {stats.map((stat) => <StatCard key={stat.label} label={stat.label} value={loading ? '—' : String(stat.value)} detail={loading ? 'Loading statistics' : stat.detail} accent={stat.accent} />)}
      </section>

      <section className="grid gap-5 xl:grid-cols-[minmax(0,1.6fr)_minmax(280px,0.8fr)]">
        <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-surface shadow-sm shadow-slate-200/30">
          <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4 sm:px-6">
            <div><h3 className="text-sm font-semibold text-slate-900">Recent tasks</h3><p className="mt-1 text-xs text-slate-400">Latest work at a glance</p></div>
            <Link to="/tasks" className="text-xs font-semibold text-accent hover:text-accent-hover">View all</Link>
          </div>
          {loading ? (
            <div className="space-y-4 p-6">{[1, 2, 3].map((item) => <div key={item} className="h-12 animate-pulse rounded-lg bg-slate-100" />)}</div>
          ) : recentTasks.length ? (
            <div className="divide-y divide-slate-100">
              {recentTasks.map((task) => (
                <Link key={task.id} to={`/tasks/${task.id}`} className="flex items-center justify-between gap-4 px-5 py-4 transition hover:bg-slate-50 sm:px-6">
                  <span className="min-w-0"><span className="block truncate text-sm font-medium text-slate-800">{task.title}</span><span className="mt-1 block text-xs text-slate-400">Updated {formatDate(task.updatedAt)}</span></span>
                  <StatusBadge status={task.status} />
                </Link>
              ))}
            </div>
          ) : (
            <div className="px-6 py-12 text-center">
              <h4 className="text-sm font-semibold text-slate-800">{role === 'MEMBER' ? 'Nothing assigned yet' : 'A fresh start'}</h4>
              <p className="mx-auto mt-1 max-w-xs text-xs leading-5 text-slate-500">{role === 'MEMBER' ? 'Tasks assigned to you will appear here.' : 'Create a task to get the team moving.'}</p>
              {role !== 'MEMBER' && <Link to="/tasks/new" className="mt-4 inline-flex text-xs font-semibold text-accent hover:text-accent-hover">Create the first task</Link>}
            </div>
          )}
        </div>

        <div className="rounded-2xl border border-slate-200/80 bg-surface p-5 shadow-sm shadow-slate-200/30 sm:p-6">
          <div className="flex items-center justify-between"><div><h3 className="text-sm font-semibold text-slate-900">Completion overview</h3><p className="mt-1 text-xs text-slate-400">Progress across {role === 'MEMBER' ? 'your assignments' : 'the team'}</p></div><span className="grid h-10 w-10 place-items-center rounded-xl bg-emerald-50 text-emerald-600">✓</span></div>
          {loading ? <div className="mt-8 h-28 animate-pulse rounded-xl bg-slate-100" /> : (
            <>
              <div className="mt-8 flex items-end justify-between"><p className="text-4xl font-semibold tracking-tight text-slate-900">{completionRate}<span className="ml-1 text-2xl text-slate-400">%</span></p><p className="pb-1 text-xs text-slate-500">{completed} of {tasks.length} complete</p></div>
              <div className="mt-4 h-2 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-emerald-500 transition-all" style={{ width: `${completionRate}%` }} /></div>
              <div className="mt-6 grid grid-cols-2 gap-3">
                <div className="rounded-xl bg-slate-50 p-3"><p className="text-[11px] font-medium text-slate-400">In progress</p><p className="mt-1 text-lg font-semibold text-slate-800">{inProgress}</p></div>
                <div className="rounded-xl bg-slate-50 p-3"><p className="text-[11px] font-medium text-slate-400">To do</p><p className="mt-1 text-lg font-semibold text-slate-800">{tasks.filter((task) => task.status === 'TODO').length}</p></div>
              </div>
            </>
          )}
        </div>
      </section>
    </div>
  )
}

function StatCard({
  label,
  value,
  detail,
  accent,
}: {
  label: string
  value: string
  detail: string
  accent: 'indigo' | 'blue' | 'rose' | 'amber' | 'emerald'
}) {
  const accentClasses = {
    indigo: 'bg-indigo-50 text-accent',
    blue: 'bg-blue-50 text-blue-600',
    rose: 'bg-rose-50 text-rose-600',
    amber: 'bg-amber-50 text-amber-700',
    emerald: 'bg-emerald-50 text-emerald-600',
  }
  return (
    <article className="rounded-2xl border border-slate-200/80 bg-surface p-5 shadow-sm shadow-slate-200/30">
      <div className="flex items-start justify-between"><p className="text-xs font-medium text-slate-500">{label}</p><span className={`grid h-8 w-8 place-items-center rounded-lg ${accentClasses[accent]}`}><span className="h-2 w-2 rounded-full bg-current" /></span></div>
      <p className="mt-5 text-[30px] font-semibold leading-none tracking-tight text-slate-900">{value}</p>
      <p className="mt-2 text-[11px] text-slate-400">{detail}</p>
    </article>
  )
}
