export type UserRole = 'ADMIN' | 'MANAGER' | 'MEMBER'

export type User = {
  id: string
  name: string
  email: string
  role: UserRole
  createdAt: string
  updatedAt: string
}

export type TeamUser = Pick<User, 'id' | 'name' | 'role'>

export type TaskStatus = 'TODO' | 'IN_PROGRESS' | 'COMPLETED'
export type TaskPriority = 'LOW' | 'MEDIUM' | 'HIGH'

export type Task = {
  id: string
  title: string
  description: string | null
  status: TaskStatus
  priority: TaskPriority
  dueDate: string | null
  createdById: string
  assigneeId: string
  createdAt: string
  updatedAt: string
}

export type TaskInput = {
  title: string
  assigneeId: string
  description?: string | null
  status?: TaskStatus
  priority?: TaskPriority
  dueDate?: string | null
}

export type TaskFilters = {
  search?: string
  status?: TaskStatus | ''
  priority?: TaskPriority | ''
  page?: number
  limit?: number
}

export type TaskPage = {
  tasks: Task[]
  pagination: {
    page: number
    limit: number
    total: number
    totalPages: number
  }
}

export class ApiError extends Error {
  readonly status: number

  constructor(
    message: string,
    status: number,
  ) {
    super(message)
    this.name = 'ApiError'
    this.status = status
  }
}

const apiBaseUrl = (import.meta.env.VITE_API_URL || 'http://localhost:3000/api').replace(
  /\/$/,
  '',
)

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(`${apiBaseUrl}${path}`, {
    ...init,
    credentials: 'include',
    headers: {
      ...(init.body ? { 'Content-Type': 'application/json' } : {}),
      ...init.headers,
    },
  })

  if (response.status === 204) {
    return undefined as T
  }

  const body: unknown = await response.json().catch(() => null)

  if (!response.ok) {
    if (
      response.status === 401 &&
      !path.startsWith('/auth/') &&
      typeof window !== 'undefined'
    ) {
      window.dispatchEvent(new Event('auth:expired'))
    }

    const message =
      typeof body === 'object' &&
      body !== null &&
      'error' in body &&
      typeof body.error === 'string'
        ? body.error
        : 'Something went wrong. Please try again.'
    throw new ApiError(message, response.status)
  }

  return body as T
}

export const authApi = {
  me: () => request<{ user: User }>('/auth/me'),
  login: (email: string, password: string) =>
    request<{ user: User }>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    }),
  register: (name: string, email: string, password: string) =>
    request<{ user: User }>('/auth/register', {
      method: 'POST',
      body: JSON.stringify({ name, email, password }),
    }),
  logout: () => request<void>('/auth/logout', { method: 'POST' }),
}

export const adminApi = {
  listUsers: () => request<{ users: User[] }>('/admin/users'),
  createUser: (role: 'MANAGER' | 'MEMBER', input: { name: string; email: string; password: string }) =>
    request<{ user: User }>(`/admin/users/${role === 'MANAGER' ? 'managers' : 'members'}`, {
      method: 'POST',
      body: JSON.stringify(input),
    }),
  changeRole: (id: string, role: UserRole) =>
    request<{ user: User }>(`/admin/users/${encodeURIComponent(id)}/role`, {
      method: 'PATCH',
      body: JSON.stringify({ role }),
    }),
}

export const teamApi = {
  listUsers: () => request<{ users: TeamUser[] }>('/team/users'),
}

export const taskApi = {
  async list(filters: TaskFilters = {}) {
    const params = new URLSearchParams()
    Object.entries(filters).forEach(([key, value]) => {
      if (value !== undefined && value !== '') {
        params.set(key, String(value))
      }
    })
    const query = params.toString()
    return request<TaskPage>(`/tasks${query ? `?${query}` : ''}`)
  },
  get: (id: string) => request<{ task: Task }>(`/tasks/${encodeURIComponent(id)}`),
  create: (input: TaskInput) =>
    request<{ task: Task }>('/tasks', {
      method: 'POST',
      body: JSON.stringify(input),
    }),
  update: (id: string, changes: Partial<TaskInput>) =>
    request<{ task: Task }>(`/tasks/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(changes),
    }),
  remove: (id: string) =>
    request<void>(`/tasks/${encodeURIComponent(id)}`, { method: 'DELETE' }),
}

export async function getAllTasks(): Promise<Task[]> {
  const firstPage = await taskApi.list({ page: 1, limit: 100 })
  const pages = [firstPage]

  for (let page = 2; page <= firstPage.pagination.totalPages; page += 1) {
    pages.push(await taskApi.list({ page, limit: 100 }))
  }

  return pages.flatMap((page) => page.tasks)
}
