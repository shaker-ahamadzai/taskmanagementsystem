import { useState } from 'react'
import { Link } from 'react-router-dom'
import { taskApi } from '../lib/api'
import type { Task, TaskStatus, UserRole } from '../lib/api'
import { apiErrorMessage } from '../lib/errors'
import { useToast } from './useToast'
import { PriorityLabel, StatusBadge } from './TaskBadges'
import { StatusSelect } from './StatusControl'

function formatDueDate(value: string | null): string {
  if (!value) return 'No due date'
  return new Intl.DateTimeFormat(undefined, {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(value))
}

export function TaskListItem({
  task,
  role,
  canManage,
  creatorName,
  assigneeName,
  onChange,
  onDelete,
}: {
  task: Task
  role: UserRole
  canManage: boolean
  creatorName?: string
  assigneeName?: string
  onChange: (task: Task) => void
  onDelete?: (task: Task) => void
}) {
  const { showToast } = useToast()
  const [updating, setUpdating] = useState(false)

  async function updateStatus(status: TaskStatus) {
    setUpdating(true)
    try {
      const { task: updated } = await taskApi.update(task.id, { status })
      onChange(updated)
      showToast('Task status updated.')
    } catch (error) {
      showToast(apiErrorMessage(error, 'Could not update this task.'), 'error')
    } finally {
      setUpdating(false)
    }
  }

  return (
    <article className="grid grid-cols-2 gap-3 border-b border-slate-100 px-4 py-4 last:border-b-0 sm:grid-cols-4 sm:items-center sm:px-5 lg:grid-cols-[minmax(0,1.5fr)_minmax(130px,0.65fr)_minmax(100px,0.6fr)_minmax(130px,0.8fr)_auto]">
      <div className="col-span-2 min-w-0 sm:col-span-4 lg:col-span-1">
        <Link to={`/tasks/${task.id}`} className="block truncate text-sm font-semibold text-slate-800 hover:text-accent">
          {task.title}
        </Link>
        <p className="mt-1 truncate text-xs text-slate-400">{task.description || 'No description'}</p>
        {role !== 'MEMBER' && (
          <p className="mt-2 truncate text-[11px] text-slate-400">
            Created by {creatorName ?? 'Unknown'} · Assigned to {assigneeName ?? 'Unknown'}
          </p>
        )}
      </div>

      <div className="col-span-1 flex min-w-0 items-center gap-2 sm:block">
        {role === 'MEMBER' ? (
          <StatusSelect
            label={`Status for ${task.title}`}
            status={task.status}
            disabled={updating}
            onChange={(nextStatus) => void updateStatus(nextStatus)}
          />
        ) : <StatusBadge status={task.status} />}
      </div>

      <div className="col-span-1 flex min-w-0 items-center gap-2 sm:block">
        <span className="w-16 text-[10px] font-semibold uppercase tracking-wide text-slate-400 sm:hidden">Priority</span>
        <PriorityLabel priority={task.priority} />
      </div>

      <p className="col-span-1 self-center text-xs text-slate-500">Due {formatDueDate(task.dueDate)}</p>

      <div className="col-span-2 flex flex-wrap items-center justify-start gap-1 sm:col-span-1 sm:justify-end lg:col-span-1">
        <Link to={`/tasks/${task.id}`} className="rounded-lg px-2.5 py-1.5 text-xs font-semibold text-slate-500 hover:bg-slate-100">
          Details
        </Link>
        {canManage && (
          <>
            <Link to={`/tasks/${task.id}/edit`} aria-label={`Edit ${task.title}`} className="rounded-lg px-2.5 py-1.5 text-xs font-semibold text-accent hover:bg-indigo-50">
              Edit
            </Link>
            {onDelete && (
              <button type="button" onClick={() => onDelete(task)} className="rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-400 hover:bg-rose-50 hover:text-rose-600">
                Delete
              </button>
            )}
          </>
        )}
      </div>
    </article>
  )
}
