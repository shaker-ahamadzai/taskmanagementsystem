import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { AuthContext } from './auth/AuthContext'
import type { AuthContextValue } from './auth/AuthContext'
import { AppLayout } from './components/AppLayout'
import { TaskListItem } from './components/TaskListItem'
import { ToastProvider } from './components/ToastProvider'
import { TaskEditorPage } from './pages/TaskEditorPage'
import { UserManagementPage } from './pages/UserManagementPage'
import type { Task, User, UserRole } from './lib/api'
import { ApiError } from './lib/api'
import { apiErrorMessage } from './lib/errors'
import { RoleRoute } from './App'
import { ThemeProvider } from './theme/ThemeProvider'
import './index.css'

function authValue(role: UserRole): AuthContextValue {
  const user: User = {
    id: 'manager-id',
    name: 'Team Manager',
    email: 'manager@example.com',
    role,
    createdAt: '2025-01-01T00:00:00.000Z',
    updatedAt: '2025-01-01T00:00:00.000Z',
  }
  return {
    user,
    loading: false,
    authError: '',
    login: async () => {},
    register: async () => {},
    logout: async () => {},
    refreshUser: async () => {},
  }
}

function renderWithAuth(ui: ReactNode, role: UserRole) {
  return render(
    <ThemeProvider>
      <AuthContext.Provider value={authValue(role)}>
        <ToastProvider>{ui}</ToastProvider>
      </AuthContext.Provider>
    </ThemeProvider>,
  )
}

describe('role-aware frontend', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
    window.localStorage.clear()
  })
  afterEach(() => cleanup())

  it.each([
    ['ADMIN', 'All Tasks', 'User Management', 'Create Task'],
    ['MANAGER', 'Team Tasks', undefined, 'Create Task'],
    ['MEMBER', 'My Assigned Tasks', undefined, undefined],
  ] as const)('shows navigation appropriate for %s', (role, taskLabel, adminLink, createLink) => {
    renderWithAuth(
      <MemoryRouter initialEntries={['/']}>
        <Routes>
          <Route element={<AppLayout />}>
            <Route index element={<div>Dashboard</div>} />
            <Route path="/tasks" element={<div>Tasks</div>} />
            <Route path="/profile" element={<div>Profile</div>} />
            <Route path="/users" element={<div>Users</div>} />
            <Route path="/tasks/new" element={<div>Create</div>} />
          </Route>
        </Routes>
      </MemoryRouter>,
      role,
    )

    expect(screen.getByRole('link', { name: taskLabel })).toBeTruthy()
    if (adminLink) expect(screen.getByRole('link', { name: adminLink })).toBeTruthy()
    else expect(screen.queryByRole('link', { name: 'User Management' })).toBeNull()
    if (createLink) expect(screen.getByRole('link', { name: createLink })).toBeTruthy()
    else expect(screen.queryByRole('link', { name: 'Create Task' })).toBeNull()
  })

  it.each(['ADMIN', 'MANAGER', 'MEMBER'] as const)('keeps %s sidebar states legible in both themes', (role) => {
    renderWithAuth(
      <MemoryRouter initialEntries={['/tasks']}>
        <Routes>
          <Route element={<AppLayout />}>
            <Route path="/tasks" element={<div>Task list</div>} />
            <Route path="/" element={<div>Dashboard</div>} />
            <Route path="/profile" element={<div>Profile</div>} />
            <Route path="/users" element={<div>Users</div>} />
            <Route path="/tasks/new" element={<div>Create</div>} />
          </Route>
        </Routes>
      </MemoryRouter>,
      role,
    )

    const activeLink = screen.getByRole('link', {
      name: role === 'ADMIN' ? 'All Tasks' : role === 'MANAGER' ? 'Team Tasks' : 'My Assigned Tasks',
    })
    const inactiveLink = screen.getByRole('link', { name: 'Dashboard' })
    expect(activeLink.className).toContain('bg-white/10')
    expect(activeLink.className).toContain('text-white')
    expect(inactiveLink.className).toContain('text-sidebar-muted')

    fireEvent.click(screen.getByRole('button', { name: 'Switch to dark theme' }))
    expect(document.documentElement.dataset.theme).toBe('dark')
    expect(activeLink.className).toContain('text-white')
    expect(inactiveLink.className).toContain('hover:text-sidebar-hover')
  })

  it('blocks members from routes reserved for task managers', () => {
    renderWithAuth(
      <MemoryRouter initialEntries={['/tasks/new']}>
        <Routes>
          <Route element={<RoleRoute roles={['ADMIN', 'MANAGER']} />}>
            <Route path="/tasks/new" element={<p>Create form</p>} />
          </Route>
          <Route path="/" element={<p>Dashboard fallback</p>} />
        </Routes>
      </MemoryRouter>,
      'MEMBER',
    )

    expect(screen.queryByText('Create form')).toBeNull()
    expect(screen.getByText('Dashboard fallback')).toBeTruthy()
  })

  it('toggles and persists the selected theme', () => {
    const view = renderWithAuth(
      <MemoryRouter initialEntries={['/']}>
        <Routes><Route element={<AppLayout />}><Route index element={<div>Dashboard</div>} /></Route></Routes>
      </MemoryRouter>,
      'MEMBER',
    )

    fireEvent.click(screen.getByRole('button', { name: 'Switch to dark theme' }))
    expect(document.documentElement.dataset.theme).toBe('dark')
    expect(window.localStorage.getItem('daymark-theme')).toBe('dark')
    expect(screen.getByRole('button', { name: 'Switch to light theme' }).getAttribute('aria-pressed')).toBe('true')

    view.unmount()
    renderWithAuth(
      <MemoryRouter initialEntries={['/']}>
        <Routes><Route element={<AppLayout />}><Route index element={<div>Dashboard</div>} /></Route></Routes>
      </MemoryRouter>,
      'MEMBER',
    )
    expect(screen.getByRole('button', { name: 'Switch to light theme' })).toBeTruthy()
    expect(document.documentElement.dataset.theme).toBe('dark')
  })

  it('uses the system dark preference when the user has not selected a theme', () => {
    const mediaQuery = {
      matches: true,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }
    vi.stubGlobal('matchMedia', () => mediaQuery)

    renderWithAuth(
      <MemoryRouter initialEntries={['/']}>
        <Routes><Route element={<AppLayout />}><Route index element={<div>Dashboard</div>} /></Route></Routes>
      </MemoryRouter>,
      'MANAGER',
    )

    expect(document.documentElement.dataset.theme).toBe('dark')
    expect(window.localStorage.getItem('daymark-theme')).toBeNull()
  })

  it('uses semantic dark control colors and targeted autofill styling', () => {
    const themeCss = readFileSync(join(process.cwd(), 'src/index.css'), 'utf8')
    expect(themeCss).toContain('--color-control: var(--ui-control)')
    expect(themeCss).toContain('--ui-control: #ffffff')
    expect(themeCss).toContain('--ui-control: #0f172a')
    expect(themeCss).toContain('.form-input:-webkit-autofill')
    expect(themeCss).toContain('-webkit-box-shadow: 0 0 0 1000px var(--ui-control) inset !important')
    expect(themeCss).toContain('select option')
    expect(themeCss).not.toContain('[class~="bg-white"]')
  })

  it.each(['ADMIN', 'MANAGER'] as const)('%s can reach task creation routes', (role) => {
    renderWithAuth(
      <MemoryRouter initialEntries={['/tasks/new']}>
        <Routes>
          <Route element={<RoleRoute roles={['ADMIN', 'MANAGER']} />}>
            <Route path="/tasks/new" element={<p>Create form</p>} />
          </Route>
          <Route path="/" element={<p>Dashboard fallback</p>} />
        </Routes>
      </MemoryRouter>,
      role,
    )

    expect(screen.getByText('Create form')).toBeTruthy()
    expect(screen.queryByText('Dashboard fallback')).toBeNull()
  })

  it('gives Members status controls but no task editing or deletion controls', () => {
    const task: Task = {
      id: 'task-id',
      title: 'Assigned task',
      description: null,
      status: 'TODO',
      priority: 'HIGH',
      dueDate: null,
      createdById: 'manager-id',
      assigneeId: 'member-id',
      createdAt: '2025-01-01T00:00:00.000Z',
      updatedAt: '2025-01-01T00:00:00.000Z',
    }

    renderWithAuth(
      <MemoryRouter>
        <TaskListItem task={task} role="MEMBER" canManage={false} onChange={() => {}} onDelete={() => {}} />
      </MemoryRouter>,
      'MEMBER',
    )

    expect(screen.getByRole('combobox', { name: 'Status for Assigned task' })).toBeTruthy()
    expect(screen.queryByRole('link', { name: 'Edit Assigned task' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Delete' })).toBeNull()
  })

  it('limits Manager assignee choices to Members and submits the selected assignee', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (url.endsWith('/team/users')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            users: [
              { id: 'member-id', name: 'A Team Member', role: 'MEMBER' },
              { id: 'admin-id', name: 'An Admin', role: 'ADMIN' },
            ],
          }),
        } as Response
      }

      expect(url.endsWith('/tasks')).toBe(true)
      expect(init?.method).toBe('POST')
      return {
        ok: true,
        status: 201,
        json: async () => ({
          task: {
            id: 'task-id',
            title: 'Review portfolio',
            description: null,
            status: 'TODO',
            priority: 'MEDIUM',
            dueDate: null,
            createdById: 'manager-id',
            assigneeId: 'member-id',
            createdAt: '2025-01-01T00:00:00.000Z',
            updatedAt: '2025-01-01T00:00:00.000Z',
          },
        }),
      } as Response
    })
    vi.stubGlobal('fetch', fetchMock)

    renderWithAuth(
      <MemoryRouter initialEntries={['/tasks/new']}>
        <Routes><Route path="/tasks/new" element={<TaskEditorPage />} /></Routes>
      </MemoryRouter>,
      'MANAGER',
    )

    const assignee = await screen.findByLabelText(/Assignee/)
    expect(screen.getByRole('option', { name: 'A Team Member (member)' })).toBeTruthy()
    expect(screen.queryByRole('option', { name: 'An Admin (admin)' })).toBeNull()
    fireEvent.change(screen.getByPlaceholderText('e.g. Prepare project presentation'), { target: { value: 'Review portfolio' } })
    fireEvent.change(assignee, { target: { value: 'member-id' } })
    fireEvent.click(screen.getByRole('button', { name: 'Create task' }))

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2))
    const createRequest = fetchMock.mock.calls[1]
    expect(JSON.parse(String(createRequest[1]?.body))).toMatchObject({ title: 'Review portfolio', assigneeId: 'member-id' })
  })

  it('uses one Create User form with Manager/Member roles and refreshes the list', async () => {
    let createCount = 0
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (init?.method === 'POST') {
        createCount += 1
        return {
          ok: true,
          status: 201,
          json: async () => ({
            user: {
              id: 'created-user',
              name: 'Created User',
              email: 'created@example.com',
              role: 'MANAGER',
              createdAt: '2025-01-01T00:00:00.000Z',
              updatedAt: '2025-01-01T00:00:00.000Z',
            },
          }),
        } as Response
      }

      expect(url.endsWith('/admin/users')).toBe(true)
      return {
        ok: true,
        status: 200,
        json: async () => ({
          users: createCount
            ? [{
              id: 'created-user',
              name: 'Created User',
              email: 'created@example.com',
              role: 'MANAGER',
              createdAt: '2025-01-01T00:00:00.000Z',
              updatedAt: '2025-01-01T00:00:00.000Z',
            }]
            : [],
        }),
      } as Response
    })
    vi.stubGlobal('fetch', fetchMock)

    renderWithAuth(<UserManagementPage />, 'ADMIN')

    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.queryByLabelText('Full Name')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Create User' }))
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByRole('heading', { name: 'Create User' })).toBeTruthy()
    expect(screen.queryByRole('heading', { name: 'Create manager' })).toBeNull()
    expect(screen.queryByRole('heading', { name: 'Create member' })).toBeNull()
    const roleSelect = await within(dialog).findByLabelText('Role')
    expect(screen.getByRole('option', { name: 'Manager' })).toBeTruthy()
    expect(screen.getByRole('option', { name: 'Member' })).toBeTruthy()
    expect(screen.queryByRole('option', { name: 'Admin' })).toBeNull()

    fireEvent.change(within(dialog).getByLabelText('Full Name'), { target: { value: 'Created User' } })
    fireEvent.change(within(dialog).getByLabelText('Email'), { target: { value: 'created@example.com' } })
    fireEvent.change(within(dialog).getByLabelText('Initial password'), { target: { value: 'initial-password' } })
    fireEvent.change(roleSelect, { target: { value: 'MANAGER' } })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Create User' }))

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    await waitFor(() => expect(screen.getByRole('status').textContent).toContain('Created User'))
    expect(fetchMock).toHaveBeenCalledTimes(3)
    expect(String(fetchMock.mock.calls[1][0])).toContain('/admin/users/managers')
    expect(JSON.parse(String(fetchMock.mock.calls[1][1]?.body))).toMatchObject({
      name: 'Created User',
      email: 'created@example.com',
    })

  })

  it('closes the Create User modal with close, backdrop, and Escape actions', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({ users: [] }),
    })) as unknown as typeof fetch)

    renderWithAuth(<UserManagementPage />, 'ADMIN')
    const openButton = await screen.findByRole('button', { name: 'Create User' })

    fireEvent.click(openButton)
    expect(screen.getByRole('dialog')).toBeTruthy()
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Close create user dialog' }))
    fireEvent.keyDown(document, { key: 'Tab', shiftKey: true })
    expect(document.activeElement).toBe(within(screen.getByRole('dialog')).getByRole('button', { name: 'Create User' }))
    fireEvent.click(screen.getByRole('button', { name: 'Close create user dialog' }))
    expect(screen.queryByRole('dialog')).toBeNull()

    fireEvent.click(openButton)
    fireEvent.mouseDown(screen.getByTestId('create-user-modal-backdrop'))
    expect(screen.queryByRole('dialog')).toBeNull()

    fireEvent.click(openButton)
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('keeps the modal open and prevents closing while creation is in progress', async () => {
    let resolveCreate: ((response: Response) => void) | undefined
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (init?.method === 'POST') {
        return new Promise<Response>((resolve) => {
          resolveCreate = resolve
        })
      }
      expect(url.endsWith('/admin/users')).toBe(true)
      return {
        ok: true,
        status: 200,
        json: async () => ({ users: [] }),
      } as Response
    })
    vi.stubGlobal('fetch', fetchMock)

    renderWithAuth(<UserManagementPage />, 'ADMIN')
    fireEvent.click(await screen.findByRole('button', { name: 'Create User' }))
    const dialog = screen.getByRole('dialog')
    fireEvent.change(within(dialog).getByLabelText('Full Name'), { target: { value: 'Pending User' } })
    fireEvent.change(within(dialog).getByLabelText('Email'), { target: { value: 'pending@example.com' } })
    fireEvent.change(within(dialog).getByLabelText('Initial password'), { target: { value: 'initial-password' } })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Create User' }))

    await waitFor(() => {
      expect(within(dialog).getByRole('button', { name: 'Close create user dialog' }).hasAttribute('disabled')).toBe(true)
    })
    fireEvent.keyDown(document, { key: 'Escape' })
    fireEvent.mouseDown(screen.getByTestId('create-user-modal-backdrop'))
    expect(screen.getByRole('dialog')).toBeTruthy()

    resolveCreate?.({
      ok: true,
      status: 201,
      json: async () => ({
        user: {
          id: 'pending-user',
          name: 'Pending User',
          email: 'pending@example.com',
          role: 'MEMBER',
          createdAt: '2025-01-01T00:00:00.000Z',
          updatedAt: '2025-01-01T00:00:00.000Z',
        },
      }),
    } as Response)
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  })

  it('lets Admins choose any role as a task assignee', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        users: [
          { id: 'admin-id', name: 'An Admin', role: 'ADMIN' },
          { id: 'manager-id', name: 'A Manager', role: 'MANAGER' },
          { id: 'member-id', name: 'A Member', role: 'MEMBER' },
        ],
      }),
    })) as unknown as typeof fetch)

    renderWithAuth(
      <MemoryRouter initialEntries={['/tasks/new']}>
        <Routes><Route path="/tasks/new" element={<TaskEditorPage />} /></Routes>
      </MemoryRouter>,
      'ADMIN',
    )

    await screen.findByLabelText(/Assignee/)
    expect(screen.getByRole('option', { name: 'An Admin (admin)' })).toBeTruthy()
    expect(screen.getByRole('option', { name: 'A Manager (manager)' })).toBeTruthy()
    expect(screen.getByRole('option', { name: 'A Member (member)' })).toBeTruthy()
  })

  it('explains common API authorization and validation errors', () => {
    expect(apiErrorMessage(new ApiError('Invalid request body', 400), 'fallback')).toBe('Invalid request body')
    expect(apiErrorMessage(new ApiError('Insufficient permissions', 403), 'fallback')).toBe('You do not have permission to do that.')
    expect(apiErrorMessage(new ApiError('Authentication required', 401), 'fallback')).toContain('session has expired')
  })
})
