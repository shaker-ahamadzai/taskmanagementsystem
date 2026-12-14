import type { TaskPriority } from '../lib/api'

export { StatusBadge } from './StatusControl'

const priorityStyles: Record<TaskPriority, string> = {
  LOW: 'text-slate-500',
  MEDIUM: 'text-amber-700',
  HIGH: 'text-rose-700',
}

export function PriorityLabel({ priority }: { priority: TaskPriority }) {
  return (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap text-xs font-semibold ${priorityStyles[priority]}`}>
      <span
        aria-hidden="true"
        className={`h-2 w-2 rounded-full ${
          priority === 'HIGH'
            ? 'bg-rose-500'
            : priority === 'MEDIUM'
              ? 'bg-amber-500'
              : 'bg-slate-400'
        }`}
      />
      {priority.charAt(0) + priority.slice(1).toLowerCase()}
    </span>
  )
}
