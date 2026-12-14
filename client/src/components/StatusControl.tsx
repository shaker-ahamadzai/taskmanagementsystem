import type { TaskStatus } from '../lib/api'

const statusNames: Record<TaskStatus, string> = {
  TODO: 'To do',
  IN_PROGRESS: 'In progress',
  COMPLETED: 'Completed',
}

const statusColors: Record<TaskStatus, string> = {
  TODO: 'bg-slate-100 text-slate-600 ring-slate-200',
  IN_PROGRESS: 'bg-blue-50 text-blue-700 ring-blue-200',
  COMPLETED: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
}

function StatusIcon({ status, className = 'h-3.5 w-3.5' }: { status: TaskStatus; className?: string }) {
  if (status === 'COMPLETED') {
    return (
      <svg aria-hidden="true" className={className} fill="none" viewBox="0 0 16 16">
        <path d="m3.25 8.25 3 3 6.5-6.5" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" />
      </svg>
    )
  }
  if (status === 'IN_PROGRESS') {
    return (
      <svg aria-hidden="true" className={className} fill="none" viewBox="0 0 16 16">
        <circle cx="8" cy="8" r="5.5" stroke="currentColor" strokeWidth="1.5" />
        <path d="M8 5v3.25l2.2 1.25" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.5" />
      </svg>
    )
  }
  return (
    <svg aria-hidden="true" className={className} fill="none" viewBox="0 0 16 16">
      <circle cx="8" cy="8" r="5.25" stroke="currentColor" strokeWidth="1.5" />
    </svg>
  )
}

export function StatusBadge({ status }: { status: TaskStatus }) {
  return (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-[11px] font-semibold ring-1 ring-inset ${statusColors[status]}`}>
      <StatusIcon status={status} />
      {statusNames[status]}
    </span>
  )
}

export function StatusSelect({
  status,
  onChange,
  label,
  disabled = false,
}: {
  status: TaskStatus
  onChange: (status: TaskStatus) => void
  label: string
  disabled?: boolean
}) {
  return (
    <span className="relative inline-flex items-center">
      <span className="pointer-events-none absolute left-2.5 z-10 inline-flex">
        <StatusIcon status={status} />
      </span>
      <select
        aria-label={label}
        className={`status-select ${statusColors[status]}`}
        disabled={disabled}
        value={status}
        onChange={(event) => onChange(event.target.value as TaskStatus)}
      >
        {(Object.keys(statusNames) as TaskStatus[]).map((value) => (
          <option key={value} value={value}>{statusNames[value]}</option>
        ))}
      </select>
      <svg aria-hidden="true" className="pointer-events-none absolute right-2 h-3.5 w-3.5" fill="none" viewBox="0 0 16 16">
        <path d="m4 6 4 4 4-4" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.5" />
      </svg>
    </span>
  )
}
