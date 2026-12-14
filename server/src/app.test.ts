import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { createServer } from 'node:http'
import { test } from 'node:test'
import type { Express } from 'express'
import argon2 from 'argon2'
import { SignJWT } from 'jose'
import { authorizeRoles, createAuthMiddleware } from './auth/middleware.js'
import { bootstrapFirstAdmin } from './admin/bootstrap.js'
import type { FirstAdminStore, FirstAdminTransaction } from './admin/bootstrap.js'
import { AdminAlreadyExistsError, LastAdminError } from './admin/errors.js'
import type { AuthUser, AuthUserStore, NewAuthUser, PublicUser } from './auth/types.js'
import { AssigneeNotFoundError, InvalidAssigneeRoleError, TaskPermissionError } from './tasks/errors.js'
import type {
  NewTask,
  TaskActor,
  TaskChanges,
  TaskFilters,
  TaskPage,
  TaskPriority,
  TaskRecord,
  TaskStatus,
  TaskStore,
} from './tasks/types.js'

process.env.DATABASE_URL =
  'postgresql://test:test@localhost:5432/taskmanagement_test?schema=public'
process.env.JWT_SECRET = 'test-only-secret-with-at-least-thirty-two-bytes'

const { app, createApp } = await import('./app.js')

const testSecret = new TextEncoder().encode('another-test-only-secret-thirty-two-bytes')

class MemoryUserStore implements AuthUserStore {
  private readonly users = new Map<string, AuthUser>()

  async findByEmail(email: string): Promise<AuthUser | null> {
    return this.users.get(email) ?? null
  }

  async create(user: NewAuthUser): Promise<AuthUser> {
    if (this.users.has(user.email)) {
      throw Object.assign(new Error('Unique constraint violation'), { code: 'P2002' })
    }

    const savedUser: AuthUser = {
      ...user,
      id: randomUUID(),
      createdAt: new Date(),
      updatedAt: new Date(),
    }

    this.users.set(user.email, savedUser)
    return savedUser
  }

  async findPublicById(id: string): Promise<PublicUser | null> {
    const user = [...this.users.values()].find((item) => item.id === id)

    if (!user) {
      return null
    }

    const { id: userId, name, email, role, createdAt, updatedAt } = user
    return { id: userId, name, email, role, createdAt, updatedAt }
  }

  async listPublicUsers(): Promise<PublicUser[]> {
    return [...this.users.values()].map(({ id, name, email, role, createdAt, updatedAt }) => ({
      id,
      name,
      email,
      role,
      createdAt,
      updatedAt,
    }))
  }

  async updateRole(id: string, role: AuthUser['role']): Promise<PublicUser | null> {
    const user = [...this.users.values()].find((item) => item.id === id)

    if (!user) {
      return null
    }

    if (
      user.role === 'ADMIN' &&
      role !== 'ADMIN' &&
      [...this.users.values()].filter((item) => item.role === 'ADMIN').length <= 1
    ) {
      throw new LastAdminError()
    }

    user.role = role
    user.updatedAt = new Date()
    return this.findPublicById(id)
  }

  setRole(id: string, role: AuthUser['role']): void {
    const user = [...this.users.values()].find((item) => item.id === id)

    assert.ok(user)
    user.role = role
  }
}

class MemoryFirstAdminStore implements FirstAdminStore {
  promotions = 0

  constructor(private readonly users: PublicUser[]) {}

  transaction<T>(operation: (transaction: FirstAdminTransaction) => Promise<T>): Promise<T> {
    return operation({
      countAdmins: async () => this.users.filter((user) => user.role === 'ADMIN').length,
      findUserByEmail: async (email) => {
        const user = this.users.find((item) => item.email === email)
        return user ? { id: user.id, email: user.email } : null
      },
      promoteToAdmin: async (id) => {
        const user = this.users.find((item) => item.id === id)
        assert.ok(user)
        user.role = 'ADMIN'
        this.promotions += 1
        return user
      },
    })
  }
}

class MemoryTaskStore implements TaskStore {
  private readonly tasks = new Map<string, TaskRecord>()

  constructor(private readonly userStore: AuthUserStore) {}

  async create(actor: TaskActor, task: NewTask): Promise<TaskRecord> {
    if (actor.role === 'MEMBER') {
      throw new TaskPermissionError()
    }

    await this.validateAssignee(actor, task.assigneeId)
    const now = new Date()
    const savedTask: TaskRecord = {
      id: randomUUID(),
      title: task.title,
      description: task.description ?? null,
      status: task.status ?? 'TODO',
      priority: task.priority ?? 'MEDIUM',
      dueDate: task.dueDate ?? null,
      createdById: actor.userId,
      assigneeId: task.assigneeId,
      createdAt: now,
      updatedAt: now,
    }

    this.tasks.set(savedTask.id, savedTask)
    return savedTask
  }

  async list(actor: TaskActor, filters: TaskFilters): Promise<TaskPage> {
    const matching = [...this.tasks.values()]
      .filter((task) => actor.role !== 'MEMBER' || task.assigneeId === actor.userId)
      .filter((task) => !filters.status || task.status === filters.status)
      .filter((task) => !filters.priority || task.priority === filters.priority)
      .filter(
        (task) =>
          !filters.search ||
          task.title.toLowerCase().includes(filters.search.toLowerCase()),
      )
      .sort((left, right) => right.createdAt.getTime() - left.createdAt.getTime())

    return {
      tasks: matching.slice((filters.page - 1) * filters.limit, filters.page * filters.limit),
      total: matching.length,
    }
  }

  async findById(actor: TaskActor, id: string): Promise<TaskRecord | null> {
    const task = this.tasks.get(id)
    return task && (actor.role !== 'MEMBER' || task.assigneeId === actor.userId)
      ? task
      : null
  }

  async update(
    actor: TaskActor,
    id: string,
    changes: TaskChanges,
  ): Promise<TaskRecord | null> {
    if (
      actor.role === 'MEMBER' &&
      Object.keys(changes).some((key) => key !== 'status')
    ) {
      throw new TaskPermissionError()
    }

    const task = this.tasks.get(id)

    if (
      !task ||
      (actor.role === 'MANAGER' && task.createdById !== actor.userId) ||
      (actor.role === 'MEMBER' && task.assigneeId !== actor.userId)
    ) {
      return null
    }

    if (changes.assigneeId) {
      await this.validateAssignee(actor, changes.assigneeId)
    }

    const updatedTask = { ...task, ...changes, updatedAt: new Date() }
    this.tasks.set(id, updatedTask)
    return updatedTask
  }

  async delete(actor: TaskActor, id: string): Promise<boolean> {
    if (actor.role === 'MEMBER') {
      return false
    }

    const task = this.tasks.get(id)
    if (!task || (actor.role === 'MANAGER' && task.createdById !== actor.userId)) {
      return false
    }
    return this.tasks.delete(id)
  }

  private async validateAssignee(actor: TaskActor, assigneeId: string): Promise<void> {
    const assignee = await this.userStore.findPublicById(assigneeId)

    if (!assignee) {
      throw new AssigneeNotFoundError()
    }

    if (actor.role === 'MANAGER' && assignee.role !== 'MEMBER') {
      throw new InvalidAssigneeRoleError()
    }
  }
}

function createTestApp(
  userStore = new MemoryUserStore(),
  secureCookies = false,
  taskStore?: TaskStore,
): Express {
  return createApp({
    userStore,
    jwtSecret: testSecret,
    secureCookies,
    taskStore: taskStore ?? new MemoryTaskStore(userStore),
  })
}

function addRoleTestRoutes(application: Express, userStore: MemoryUserStore): void {
  const authenticate = createAuthMiddleware({
    userStore,
    jwtSecret: testSecret,
    secureCookies: false,
  })

  application.get(
    '/test/roles/admin',
    authenticate,
    authorizeRoles('ADMIN'),
    (_request, response) => response.status(204).end(),
  )
  application.get(
    '/test/roles/manager',
    authenticate,
    authorizeRoles('MANAGER'),
    (_request, response) => response.status(204).end(),
  )
  application.get(
    '/test/roles/member',
    authenticate,
    authorizeRoles('MEMBER'),
    (_request, response) => response.status(204).end(),
  )
}

async function withServer(
  application: Express,
  run: (baseUrl: string) => Promise<void>,
): Promise<void> {
  const server = createServer(application)
  server.listen(0)
  await once(server, 'listening')

  const address = server.address()
  assert(address && typeof address !== 'string')

  try {
    await run(`http://127.0.0.1:${address.port}`)
  } finally {
    await new Promise<void>((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()))
    })
  }
}

async function register(
  baseUrl: string,
  password = 'correct-horse-battery-staple',
  email = 'User@example.com',
  name = 'Portfolio User',
) {
  return fetch(`${baseUrl}/api/auth/register`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      name,
      email,
      password,
    }),
  })
}

function authCookie(response: Response): string {
  const setCookie = response.headers.get('set-cookie')
  assert.ok(setCookie)
  assert.match(setCookie, /HttpOnly/i)
  assert.match(setCookie, /SameSite=Lax/i)
  assert.match(setCookie, /task_auth=/)
  return setCookie.split(';', 1)[0]
}

async function registerAsRole(
  baseUrl: string,
  userStore: MemoryUserStore,
  email: string,
  role: AuthUser['role'],
): Promise<{ user: PublicUser; cookie: string }> {
  const response = await register(
    baseUrl,
    'correct-horse-battery-staple',
    email,
    email.split('@')[0],
  )
  const body = (await response.json()) as { user: PublicUser }
  userStore.setRole(body.user.id, role)
  return { user: { ...body.user, role }, cookie: authCookie(response) }
}

async function createTask(
  baseUrl: string,
  cookie: string,
  body: unknown,
): Promise<Response> {
  return fetch(`${baseUrl}/api/tasks`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      cookie,
    },
    body: JSON.stringify(body),
  })
}

test('health endpoint responds with an ok status', async () => {
  await withServer(app, async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/health`)

    assert.equal(response.status, 200)
    assert.deepEqual(await response.json(), { status: 'ok' })
  })
})

test('registration validates input, hashes the password, and sets a safe cookie', async () => {
  const userStore = new MemoryUserStore()

  await withServer(createTestApp(userStore), async (baseUrl) => {
    const invalidResponse = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: '  ', email: 'not-an-email', password: 'short' }),
    })
    assert.equal(invalidResponse.status, 400)

    const response = await register(baseUrl)
    assert.equal(response.status, 201)
    const body = (await response.json()) as { user: PublicUser & { password?: string } }
    assert.equal(body.user.email, 'user@example.com')
    assert.equal(body.user.name, 'Portfolio User')
    assert.equal(body.user.role, 'MEMBER')
    assert.equal('password' in body.user, false)

    const cookie = authCookie(response)
    assert.doesNotMatch(cookie, /correct-horse-battery-staple/)
    assert.doesNotMatch(response.headers.get('set-cookie') ?? '', /; Secure/i)
    const savedUser = await userStore.findByEmail('user@example.com')
    assert.ok(savedUser)
    assert.notEqual(savedUser.password, 'correct-horse-battery-staple')
    assert.equal(await argon2.verify(savedUser.password, 'correct-horse-battery-staple'), true)
  })
})

test('public registration rejects role injection and always assigns MEMBER', async () => {
  const userStore = new MemoryUserStore()

  await withServer(createTestApp(userStore), async (baseUrl) => {
    for (const role of ['ADMIN', 'MANAGER']) {
      const elevatedRegistration = await fetch(`${baseUrl}/api/auth/register`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          name: 'Attempted Elevation',
          email: `attempt-${role.toLowerCase()}@example.com`,
          password: 'correct-horse-battery-staple',
          role,
        }),
      })

      assert.equal(elevatedRegistration.status, 400)
      assert.equal(
        await userStore.findByEmail(`attempt-${role.toLowerCase()}@example.com`),
        null,
      )
    }

    const response = await register(baseUrl)
    assert.equal(response.status, 201)
    assert.equal((await response.json()).user.role, 'MEMBER')
    assert.equal((await userStore.findByEmail('user@example.com'))?.role, 'MEMBER')
  })
})

test('registration rejects an existing email', async () => {
  const userStore = new MemoryUserStore()

  await withServer(createTestApp(userStore), async (baseUrl) => {
    assert.equal((await register(baseUrl)).status, 201)
    assert.equal((await register(baseUrl)).status, 409)
  })
})

test('authentication cookie is secure when secure cookies are enabled', async () => {
  await withServer(createTestApp(new MemoryUserStore(), true), async (baseUrl) => {
    const response = await register(baseUrl)
    assert.equal(response.status, 201)
    assert.match(response.headers.get('set-cookie') ?? '', /; Secure/i)
  })
})

test('login accepts valid credentials and rejects invalid credentials', async () => {
  await withServer(createTestApp(), async (baseUrl) => {
    await register(baseUrl)

    const login = async (email: string, password: string) =>
      fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ email, password }),
      })

    assert.equal((await login('not-an-email', 'short')).status, 400)

    const success = await login('USER@example.com', 'correct-horse-battery-staple')
    assert.equal(success.status, 200)
    const body = await success.json()
    assert.equal(body.user.role, 'MEMBER')
    assert.equal('password' in body.user, false)
    authCookie(success)

    const invalid = await login('user@example.com', 'incorrect-password')
    assert.equal(invalid.status, 401)
    assert.deepEqual(await invalid.json(), { error: 'Invalid email or password' })
  })
})

test('profile is protected and returns only the authenticated user', async () => {
  await withServer(createTestApp(), async (baseUrl) => {
    const origin = 'http://localhost:5173'
    const unauthenticated = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { origin },
    })
    assert.equal(unauthenticated.status, 401)
    assert.equal(unauthenticated.headers.get('access-control-allow-origin'), origin)
    assert.equal(unauthenticated.headers.get('access-control-allow-credentials'), 'true')

    const invalidCookie = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { cookie: 'task_auth=invalid', origin },
    })
    assert.equal(invalidCookie.status, 401)

    const registration = await register(baseUrl)
    const cookie = authCookie(registration)
    const response = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { cookie, origin },
    })

    assert.equal(response.status, 200)
    const body = (await response.json()) as { user: PublicUser & { password?: string } }
    assert.equal(body.user.email, 'user@example.com')
    assert.equal(body.user.role, 'MEMBER')
    assert.equal('password' in body.user, false)
  })
})

test('role authorization distinguishes unauthenticated and forbidden requests and reloads roles', async () => {
  const userStore = new MemoryUserStore()
  const application = createTestApp(userStore)
  addRoleTestRoutes(application, userStore)

  await withServer(application, async (baseUrl) => {
    const unauthenticated = await fetch(`${baseUrl}/test/roles/admin`)
    assert.equal(unauthenticated.status, 401)
    assert.deepEqual(await unauthenticated.json(), { error: 'Authentication required' })

    const registration = await register(baseUrl)
    const user = (await registration.json()).user as PublicUser
    const cookie = authCookie(registration)

    const tokenWithElevatedClaim = await new SignJWT({ role: 'ADMIN' })
      .setProtectedHeader({ alg: 'HS256' })
      .setIssuer('task-management-api')
      .setSubject(user.id)
      .setIssuedAt()
      .setExpirationTime('1h')
      .sign(testSecret)
    const elevatedClaimResponse = await fetch(`${baseUrl}/test/roles/admin`, {
      headers: { cookie: `task_auth=${tokenWithElevatedClaim}` },
    })
    assert.equal(elevatedClaimResponse.status, 403)

    assert.equal((await fetch(`${baseUrl}/test/roles/member`, { headers: { cookie } })).status, 204)
    assert.equal((await fetch(`${baseUrl}/test/roles/manager`, { headers: { cookie } })).status, 403)
    assert.equal((await fetch(`${baseUrl}/test/roles/admin`, { headers: { cookie } })).status, 403)

    userStore.setRole(user.id, 'MANAGER')
    assert.equal((await fetch(`${baseUrl}/test/roles/manager`, { headers: { cookie } })).status, 204)
    assert.equal((await fetch(`${baseUrl}/test/roles/member`, { headers: { cookie } })).status, 403)
    assert.equal((await fetch(`${baseUrl}/test/roles/admin`, { headers: { cookie } })).status, 403)

    userStore.setRole(user.id, 'ADMIN')
    assert.equal((await fetch(`${baseUrl}/test/roles/admin`, { headers: { cookie } })).status, 204)
  })
})

test('admin user management rejects unauthenticated and non-admin access', async () => {
  await withServer(createTestApp(), async (baseUrl) => {
    const unauthenticated = await fetch(`${baseUrl}/api/admin/users`)
    assert.equal(unauthenticated.status, 401)

    const registration = await register(baseUrl)
    const body = (await registration.json()) as { user: PublicUser }
    const cookie = authCookie(registration)
    const forbidden = await fetch(`${baseUrl}/api/admin/users`, {
      headers: { cookie },
    })

    assert.equal(forbidden.status, 403)
    assert.equal((await forbidden.json()).error, 'Insufficient permissions')
    assert.equal(body.user.role, 'MEMBER')
  })
})

test('team directory requires Admin or Manager and returns only minimal profiles', async () => {
  const userStore = new MemoryUserStore()

  await withServer(createTestApp(userStore), async (baseUrl) => {
    const unauthenticated = await fetch(`${baseUrl}/api/team/users`)
    assert.equal(unauthenticated.status, 401)

    const memberRegistration = await register(
      baseUrl,
      'correct-horse-battery-staple',
      'member@example.com',
      'Team Member',
    )
    const member = (await memberRegistration.json()).user as PublicUser
    const memberCookie = authCookie(memberRegistration)
    const forbidden = await fetch(`${baseUrl}/api/team/users`, {
      headers: { cookie: memberCookie },
    })
    assert.equal(forbidden.status, 403)

    userStore.setRole(member.id, 'MANAGER')
    const directoryResponse = await fetch(`${baseUrl}/api/team/users`, {
      headers: { cookie: memberCookie },
    })
    assert.equal(directoryResponse.status, 200)

    const body = (await directoryResponse.json()) as {
      users: Array<Record<string, unknown>>
    }
    assert.deepEqual(body.users, [{ id: member.id, name: member.name, role: 'MANAGER' }])
    assert.equal('email' in body.users[0], false)
    assert.equal('password' in body.users[0], false)
  })
})

test('Admin can list users and create safe Manager and Member accounts', async () => {
  const userStore = new MemoryUserStore()

  await withServer(createTestApp(userStore), async (baseUrl) => {
    const adminRegistration = await register(
      baseUrl,
      'correct-horse-battery-staple',
      'admin@example.com',
      'Portfolio Admin',
    )
    const admin = (await adminRegistration.json()).user as PublicUser
    userStore.setRole(admin.id, 'ADMIN')
    const adminCookie = authCookie(adminRegistration)

    const listResponse = await fetch(`${baseUrl}/api/admin/users`, {
      headers: { cookie: adminCookie },
    })
    assert.equal(listResponse.status, 200)
    const listed = (await listResponse.json()).users as Array<PublicUser & { password?: string }>
    assert.equal(listed.length, 1)
    assert.equal(listed[0].role, 'ADMIN')
    assert.equal('password' in listed[0], false)

    const managerResponse = await fetch(`${baseUrl}/api/admin/users/managers`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie: adminCookie },
      body: JSON.stringify({
        name: 'Team Manager',
        email: ' Manager@Example.com ',
        password: 'manager-initial-password',
      }),
    })
    assert.equal(managerResponse.status, 201)
    const managerBody = (await managerResponse.json()) as {
      user: PublicUser & { password?: string }
    }
    assert.equal(managerBody.user.email, 'manager@example.com')
    assert.equal(managerBody.user.role, 'MANAGER')
    assert.equal('password' in managerBody.user, false)

    const savedManager = await userStore.findByEmail('manager@example.com')
    assert.ok(savedManager)
    assert.notEqual(savedManager.password, 'manager-initial-password')
    assert.equal(await argon2.verify(savedManager.password, 'manager-initial-password'), true)

    const memberResponse = await fetch(`${baseUrl}/api/admin/users/members`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie: adminCookie },
      body: JSON.stringify({
        name: 'Team Member',
        email: 'member@example.com',
        password: 'member-initial-password',
      }),
    })
    assert.equal(memberResponse.status, 201)
    const memberBody = (await memberResponse.json()) as {
      user: PublicUser & { password?: string }
    }
    assert.equal(memberBody.user.role, 'MEMBER')
    assert.equal('password' in memberBody.user, false)

    const managerLogin = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        email: 'MANAGER@example.com',
        password: 'manager-initial-password',
      }),
    })
    assert.equal(managerLogin.status, 200)
    assert.equal((await managerLogin.json()).user.role, 'MANAGER')

    const duplicate = await fetch(`${baseUrl}/api/admin/users/members`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie: adminCookie },
      body: JSON.stringify({
        name: 'Duplicate User',
        email: 'MANAGER@example.com',
        password: 'another-initial-password',
      }),
    })
    assert.equal(duplicate.status, 409)

    const submittedRole = await fetch(`${baseUrl}/api/admin/users/members`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie: adminCookie },
      body: JSON.stringify({
        name: 'Role Injection',
        email: 'role-injection@example.com',
        password: 'initial-password',
        role: 'ADMIN',
      }),
    })
    assert.equal(submittedRole.status, 400)
  })
})

test('Admin role changes validate roles and protect the last Admin', async () => {
  const userStore = new MemoryUserStore()

  await withServer(createTestApp(userStore), async (baseUrl) => {
    const adminRegistration = await register(
      baseUrl,
      'correct-horse-battery-staple',
      'admin@example.com',
      'Portfolio Admin',
    )
    const admin = (await adminRegistration.json()).user as PublicUser
    userStore.setRole(admin.id, 'ADMIN')
    const adminCookie = authCookie(adminRegistration)

    const memberRegistration = await register(
      baseUrl,
      'correct-horse-battery-staple',
      'member@example.com',
      'Portfolio Member',
    )
    const member = (await memberRegistration.json()).user as PublicUser
    const memberCookie = authCookie(memberRegistration)

    const roleChange = await fetch(`${baseUrl}/api/admin/users/${member.id}/role`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json', cookie: adminCookie },
      body: JSON.stringify({ role: 'MANAGER' }),
    })
    assert.equal(roleChange.status, 200)
    assert.equal((await roleChange.json()).user.role, 'MANAGER')

    const refreshedProfile = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { cookie: memberCookie },
    })
    assert.equal((await refreshedProfile.json()).user.role, 'MANAGER')

    const invalidRole = await fetch(`${baseUrl}/api/admin/users/${member.id}/role`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json', cookie: adminCookie },
      body: JSON.stringify({ role: 'OWNER' }),
    })
    assert.equal(invalidRole.status, 400)

    const demoteLastAdmin = await fetch(`${baseUrl}/api/admin/users/${admin.id}/role`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json', cookie: adminCookie },
      body: JSON.stringify({ role: 'MEMBER' }),
    })
    assert.equal(demoteLastAdmin.status, 409)
    assert.equal((await userStore.findPublicById(admin.id))?.role, 'ADMIN')
  })
})

test('first Admin bootstrap refuses when an Admin already exists', async () => {
  const now = new Date()
  const member: PublicUser = {
    id: randomUUID(),
    name: 'Existing Member',
    email: 'member@example.com',
    role: 'MEMBER',
    createdAt: now,
    updatedAt: now,
  }
  const admin: PublicUser = {
    ...member,
    id: randomUUID(),
    name: 'Existing Admin',
    email: 'admin@example.com',
    role: 'ADMIN',
  }
  const blockedStore = new MemoryFirstAdminStore([admin, member])

  await assert.rejects(
    bootstrapFirstAdmin(blockedStore, member.email),
    AdminAlreadyExistsError,
  )
  assert.equal(blockedStore.promotions, 0)

  const initialStore = new MemoryFirstAdminStore([member])
  const promoted = await bootstrapFirstAdmin(initialStore, member.email)
  assert.equal(promoted.role, 'ADMIN')
  assert.equal(initialStore.promotions, 1)
})

test('logout clears the authentication cookie', async () => {
  await withServer(createTestApp(), async (baseUrl) => {
    const registration = await register(baseUrl)
    const cookie = authCookie(registration)
    const response = await fetch(`${baseUrl}/api/auth/logout`, {
      method: 'POST',
      headers: { cookie },
    })

    assert.equal(response.status, 204)
    const setCookie = response.headers.get('set-cookie')
    assert.ok(setCookie)
    assert.match(setCookie, /task_auth=;/)
    assert.match(setCookie, /HttpOnly/i)
    assert.match(setCookie, /SameSite=Lax/i)
    assert.match(setCookie, /Expires=/i)
  })
})

test('Admin can create, view, update, reassign, and delete tasks across the team', async () => {
  const userStore = new MemoryUserStore()

  await withServer(createTestApp(userStore), async (baseUrl) => {
    const admin = await registerAsRole(baseUrl, userStore, 'admin@example.com', 'ADMIN')
    const manager = await registerAsRole(baseUrl, userStore, 'manager@example.com', 'MANAGER')
    const member = await registerAsRole(baseUrl, userStore, 'member@example.com', 'MEMBER')
    const createdResponse = await createTask(baseUrl, admin.cookie, {
      title: '  Ship API  ',
      description: 'Finish the task API',
      status: 'IN_PROGRESS',
      priority: 'HIGH',
      dueDate: '2027-01-15',
      assigneeId: member.user.id,
    })

    assert.equal(createdResponse.status, 201)
    const created = (await createdResponse.json()).task as TaskRecord
    assert.equal(created.createdById, admin.user.id)
    assert.equal(created.assigneeId, member.user.id)
    assert.equal(created.title, 'Ship API')
    assert.equal(created.status, 'IN_PROGRESS')
    assert.equal(created.priority, 'HIGH')
    assert.equal(created.description, 'Finish the task API')
    assert.equal(created.dueDate, '2027-01-15T00:00:00.000Z')

    const adminAssignedResponse = await createTask(baseUrl, admin.cookie, {
      title: 'Assigned to an Admin',
      assigneeId: admin.user.id,
    })
    assert.equal(adminAssignedResponse.status, 201)

    const managerTaskResponse = await createTask(baseUrl, manager.cookie, {
      title: 'Manager-created task',
      assigneeId: member.user.id,
    })
    assert.equal(managerTaskResponse.status, 201)
    const managerTask = (await managerTaskResponse.json()).task as TaskRecord

    const listResponse = await fetch(`${baseUrl}/api/tasks`, {
      headers: { cookie: admin.cookie },
    })
    assert.equal(listResponse.status, 200)
    const list = (await listResponse.json()) as {
      tasks: TaskRecord[]
      pagination: { page: number; limit: number; total: number; totalPages: number }
    }
    assert.equal(list.tasks.length, 3)
    assert.deepEqual(list.pagination, { page: 1, limit: 20, total: 3, totalPages: 1 })

    const detailResponse = await fetch(`${baseUrl}/api/tasks/${created.id}`, {
      headers: { cookie: admin.cookie },
    })
    assert.equal(detailResponse.status, 200)
    assert.equal((await detailResponse.json()).task.id, created.id)

    const protectedCreatorUpdate = await fetch(`${baseUrl}/api/tasks/${created.id}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json', cookie: admin.cookie },
      body: JSON.stringify({ createdById: manager.user.id }),
    })
    assert.equal(protectedCreatorUpdate.status, 400)

    const updateResponse = await fetch(`${baseUrl}/api/tasks/${created.id}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json', cookie: admin.cookie },
      body: JSON.stringify({
        title: 'Ship the finished API',
        status: 'COMPLETED',
        dueDate: null,
        assigneeId: manager.user.id,
      }),
    })
    assert.equal(updateResponse.status, 200)
    const updated = (await updateResponse.json()).task as TaskRecord
    assert.equal(updated.title, 'Ship the finished API')
    assert.equal(updated.status, 'COMPLETED')
    assert.equal(updated.dueDate, null)
    assert.equal(updated.assigneeId, manager.user.id)

    const editManagerTask = await fetch(`${baseUrl}/api/tasks/${managerTask.id}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json', cookie: admin.cookie },
      body: JSON.stringify({ title: 'Edited by Admin' }),
    })
    assert.equal(editManagerTask.status, 200)

    const deleteResponse = await fetch(`${baseUrl}/api/tasks/${managerTask.id}`, {
      method: 'DELETE',
      headers: { cookie: admin.cookie },
    })
    assert.equal(deleteResponse.status, 204)

    const missingResponse = await fetch(`${baseUrl}/api/tasks/${managerTask.id}`, {
      headers: { cookie: admin.cookie },
    })
    assert.equal(missingResponse.status, 404)
  })
})

test('task routes require authentication', async () => {
  await withServer(createTestApp(), async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/tasks`)
    assert.equal(response.status, 401)
    assert.deepEqual(await response.json(), { error: 'Authentication required' })
  })
})

test('task input is validated and invalid IDs return a client error', async () => {
  const userStore = new MemoryUserStore()

  await withServer(createTestApp(userStore), async (baseUrl) => {
    const admin = await registerAsRole(baseUrl, userStore, 'admin@example.com', 'ADMIN')

    const invalidCreate = await createTask(baseUrl, admin.cookie, {
      title: '   ',
      status: 'DONE',
      userId: randomUUID(),
      assigneeId: admin.user.id,
    })
    assert.equal(invalidCreate.status, 400)
    assert.deepEqual(await invalidCreate.json(), { error: 'Invalid request body' })

    const missingAssignee = await createTask(baseUrl, admin.cookie, {
      title: 'Missing assignee',
    })
    assert.equal(missingAssignee.status, 400)

    const invalidTaskId = await fetch(`${baseUrl}/api/tasks/not-a-uuid`, {
      headers: { cookie: admin.cookie },
    })
    assert.equal(invalidTaskId.status, 400)

    const invalidUpdate = await fetch(`${baseUrl}/api/tasks/${randomUUID()}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json', cookie: admin.cookie },
      body: JSON.stringify({}),
    })
    assert.equal(invalidUpdate.status, 400)
  })
})

test('task list supports title search, filters, and pagination', async () => {
  const userStore = new MemoryUserStore()

  await withServer(createTestApp(userStore), async (baseUrl) => {
    const admin = await registerAsRole(baseUrl, userStore, 'admin@example.com', 'ADMIN')

    await createTask(baseUrl, admin.cookie, {
      title: 'Write API tests',
      status: 'TODO',
      priority: 'HIGH',
      assigneeId: admin.user.id,
    })
    await createTask(baseUrl, admin.cookie, {
      title: 'Review API code',
      status: 'TODO',
      priority: 'HIGH',
      assigneeId: admin.user.id,
    })
    await createTask(baseUrl, admin.cookie, {
      title: 'Write frontend notes',
      status: 'COMPLETED',
      priority: 'LOW',
      assigneeId: admin.user.id,
    })

    const filtered = await fetch(
      `${baseUrl}/api/tasks?search=api&status=TODO&priority=HIGH&page=1&limit=1`,
      { headers: { cookie: admin.cookie } },
    )
    assert.equal(filtered.status, 200)
    const result = (await filtered.json()) as {
      tasks: TaskRecord[]
      pagination: { page: number; limit: number; total: number; totalPages: number }
    }
    assert.equal(result.tasks.length, 1)
    assert.match(result.tasks[0].title, /api/i)
    assert.deepEqual(result.pagination, { page: 1, limit: 1, total: 2, totalPages: 2 })

    const invalidFilter = await fetch(`${baseUrl}/api/tasks?status=DONE`, {
      headers: { cookie: admin.cookie },
    })
    assert.equal(invalidFilter.status, 400)
  })
})

test('Managers can manage only their own tasks and assign only Members', async () => {
  const userStore = new MemoryUserStore()

  await withServer(createTestApp(userStore), async (baseUrl) => {
    const manager = await registerAsRole(baseUrl, userStore, 'manager@example.com', 'MANAGER')
    const otherManager = await registerAsRole(
      baseUrl,
      userStore,
      'other-manager@example.com',
      'MANAGER',
    )
    const admin = await registerAsRole(baseUrl, userStore, 'admin@example.com', 'ADMIN')
    const member = await registerAsRole(baseUrl, userStore, 'member@example.com', 'MEMBER')
    const anotherMember = await registerAsRole(
      baseUrl,
      userStore,
      'another-member@example.com',
      'MEMBER',
    )

    const ownTaskResponse = await createTask(baseUrl, manager.cookie, {
      title: 'Manager owned task',
      assigneeId: member.user.id,
    })
    assert.equal(ownTaskResponse.status, 201)
    const ownTask = (await ownTaskResponse.json()).task as TaskRecord

    const otherTaskResponse = await createTask(baseUrl, otherManager.cookie, {
      title: 'Other manager task',
      assigneeId: member.user.id,
    })
    assert.equal(otherTaskResponse.status, 201)
    const otherTask = (await otherTaskResponse.json()).task as TaskRecord

    const teamList = await fetch(`${baseUrl}/api/tasks`, {
      headers: { cookie: manager.cookie },
    })
    assert.equal((await teamList.json()).tasks.length, 2)
    assert.equal(
      (await fetch(`${baseUrl}/api/tasks/${otherTask.id}`, {
        headers: { cookie: manager.cookie },
      })).status,
      200,
    )

    const ownUpdate = await fetch(`${baseUrl}/api/tasks/${ownTask.id}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json', cookie: manager.cookie },
      body: JSON.stringify({ title: 'Updated own task' }),
    })
    assert.equal(ownUpdate.status, 200)

    const reassignToAnotherMember = await fetch(`${baseUrl}/api/tasks/${ownTask.id}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json', cookie: manager.cookie },
      body: JSON.stringify({ assigneeId: anotherMember.user.id }),
    })
    assert.equal(reassignToAnotherMember.status, 200)
    assert.equal((await reassignToAnotherMember.json()).task.assigneeId, anotherMember.user.id)

    const otherUpdate = await fetch(`${baseUrl}/api/tasks/${otherTask.id}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json', cookie: manager.cookie },
      body: JSON.stringify({ title: 'Unauthorized edit' }),
    })
    assert.equal(otherUpdate.status, 404)

    const otherDelete = await fetch(`${baseUrl}/api/tasks/${otherTask.id}`, {
      method: 'DELETE',
      headers: { cookie: manager.cookie },
    })
    assert.equal(otherDelete.status, 404)

    const reassignToMember = await fetch(`${baseUrl}/api/tasks/${ownTask.id}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json', cookie: manager.cookie },
      body: JSON.stringify({ assigneeId: admin.user.id }),
    })
    assert.equal(reassignToMember.status, 403)

    const createForAdmin = await createTask(baseUrl, manager.cookie, {
      title: 'Invalid manager assignment',
      assigneeId: admin.user.id,
    })
    assert.equal(createForAdmin.status, 403)

    const createForManager = await createTask(baseUrl, manager.cookie, {
      title: 'Invalid manager assignment',
      assigneeId: otherManager.user.id,
    })
    assert.equal(createForManager.status, 403)

    const invalidAssignee = await createTask(baseUrl, manager.cookie, {
      title: 'Invalid assignee',
      assigneeId: 'not-a-uuid',
    })
    assert.equal(invalidAssignee.status, 400)

    const missingAssignee = await createTask(baseUrl, manager.cookie, {
      title: 'Missing assignee',
      assigneeId: randomUUID(),
    })
    assert.equal(missingAssignee.status, 404)

    const ownDelete = await fetch(`${baseUrl}/api/tasks/${ownTask.id}`, {
      method: 'DELETE',
      headers: { cookie: manager.cookie },
    })
    assert.equal(ownDelete.status, 204)
  })
})

test('Members see assigned tasks and can update only status', async () => {
  const userStore = new MemoryUserStore()

  await withServer(createTestApp(userStore), async (baseUrl) => {
    const admin = await registerAsRole(baseUrl, userStore, 'admin@example.com', 'ADMIN')
    const member = await registerAsRole(baseUrl, userStore, 'member@example.com', 'MEMBER')
    const anotherMember = await registerAsRole(
      baseUrl,
      userStore,
      'another-member@example.com',
      'MEMBER',
    )

    const assignedResponse = await createTask(baseUrl, admin.cookie, {
      title: 'Assigned to this member',
      assigneeId: member.user.id,
    })
    const otherResponse = await createTask(baseUrl, admin.cookie, {
      title: 'Assigned to another member',
      assigneeId: anotherMember.user.id,
    })
    const assignedTask = (await assignedResponse.json()).task as TaskRecord
    const otherTask = (await otherResponse.json()).task as TaskRecord

    const listResponse = await fetch(`${baseUrl}/api/tasks`, {
      headers: { cookie: member.cookie },
    })
    const memberTasks = (await listResponse.json()).tasks as TaskRecord[]
    assert.equal(memberTasks.length, 1)
    assert.equal(memberTasks[0].id, assignedTask.id)

    assert.equal(
      (await fetch(`${baseUrl}/api/tasks/${assignedTask.id}`, {
        headers: { cookie: member.cookie },
      })).status,
      200,
    )
    assert.equal(
      (await fetch(`${baseUrl}/api/tasks/${otherTask.id}`, {
        headers: { cookie: member.cookie },
      })).status,
      404,
    )

    const updateStatus = await fetch(`${baseUrl}/api/tasks/${assignedTask.id}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json', cookie: member.cookie },
      body: JSON.stringify({ status: 'COMPLETED' }),
    })
    assert.equal(updateStatus.status, 200)
    assert.equal((await updateStatus.json()).task.status, 'COMPLETED')

    for (const body of [
      { title: 'Not allowed' },
      { priority: 'HIGH' },
      { description: 'Not allowed' },
      { dueDate: '2027-02-01' },
      { assigneeId: anotherMember.user.id },
      { createdById: anotherMember.user.id },
    ]) {
      const forbiddenUpdate = await fetch(`${baseUrl}/api/tasks/${assignedTask.id}`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json', cookie: member.cookie },
        body: JSON.stringify(body),
      })
      assert.equal(forbiddenUpdate.status, 403)
    }

    assert.equal(
      (await createTask(baseUrl, member.cookie, {
        title: 'Member cannot create',
        assigneeId: member.user.id,
      })).status,
      403,
    )
    assert.equal(
      (await fetch(`${baseUrl}/api/tasks/${assignedTask.id}`, {
        method: 'DELETE',
        headers: { cookie: member.cookie },
      })).status,
      403,
    )
    assert.equal(
      (await fetch(`${baseUrl}/api/tasks/${otherTask.id}`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json', cookie: member.cookie },
        body: JSON.stringify({ status: 'COMPLETED' }),
      })).status,
      404,
    )
  })
})
