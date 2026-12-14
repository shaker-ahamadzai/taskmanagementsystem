import type { UserRole } from '../auth/types.js'

export type TaskStatus = 'TODO' | 'IN_PROGRESS' | 'COMPLETED'
export type TaskPriority = 'LOW' | 'MEDIUM' | 'HIGH'

export type TaskActor = {
  userId: string
  role: UserRole
}

export type TaskRecord = {
  id: string
  title: string
  description: string | null
  status: TaskStatus
  priority: TaskPriority
  dueDate: Date | null
  createdById: string
  assigneeId: string
  createdAt: Date
  updatedAt: Date
}

export type NewTask = {
  title: string
  assigneeId: string
  description?: string | null
  status?: TaskStatus
  priority?: TaskPriority
  dueDate?: Date | null
}

export type TaskChanges = {
  assigneeId?: string
  title?: string
  description?: string | null
  status?: TaskStatus
  priority?: TaskPriority
  dueDate?: Date | null
}

export type TaskFilters = {
  search?: string
  status?: TaskStatus
  priority?: TaskPriority
  page: number
  limit: number
}

export type TaskPage = {
  tasks: TaskRecord[]
  total: number
}

export interface TaskStore {
  create(actor: TaskActor, task: NewTask): Promise<TaskRecord>
  list(actor: TaskActor, filters: TaskFilters): Promise<TaskPage>
  findById(actor: TaskActor, id: string): Promise<TaskRecord | null>
  update(actor: TaskActor, id: string, changes: TaskChanges): Promise<TaskRecord | null>
  delete(actor: TaskActor, id: string): Promise<boolean>
}
