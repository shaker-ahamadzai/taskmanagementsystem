import type { NextFunction, RequestHandler, Response } from 'express'
import { Router } from 'express'
import type { ParamsDictionary } from 'express-serve-static-core'
import type { ParsedQs } from 'qs'
import { z } from 'zod'
import type { AuthenticatedLocals } from '../auth/middleware.js'
import { AssigneeNotFoundError, InvalidAssigneeRoleError, TaskPermissionError } from './errors.js'
import type { TaskActor, TaskStore } from './types.js'

const statusValues = ['TODO', 'IN_PROGRESS', 'COMPLETED'] as const
const priorityValues = ['LOW', 'MEDIUM', 'HIGH'] as const

const titleSchema = z.string().trim().min(1).max(200)
const descriptionSchema = z.string().max(5000).nullable()
const dueDateSchema = z
  .union([z.iso.date(), z.iso.datetime({ offset: true })])
  .transform((value) => new Date(value))

const createTaskSchema = z
  .object({
    title: titleSchema,
    assigneeId: z.string().uuid(),
    description: descriptionSchema.optional(),
    status: z.enum(statusValues).optional(),
    priority: z.enum(priorityValues).optional(),
    dueDate: dueDateSchema.nullable().optional(),
  })
  .strict()

const updateTaskSchema = z
  .object({
    assigneeId: z.string().uuid().optional(),
    title: titleSchema.optional(),
    description: descriptionSchema.optional(),
    status: z.enum(statusValues).optional(),
    priority: z.enum(priorityValues).optional(),
    dueDate: dueDateSchema.nullable().optional(),
  })
  .strict()
  .refine((changes) => Object.keys(changes).length > 0)

const memberUpdateSchema = z
  .object({
    status: z.enum(statusValues),
  })
  .strict()

const listQuerySchema = z
  .object({
    search: z.string().trim().max(100).optional(),
    status: z.enum(statusValues).optional(),
    priority: z.enum(priorityValues).optional(),
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
  })
  .strict()

const taskIdSchema = z.string().uuid()

function isPrismaErrorCode(error: unknown, code: string): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    error.code === code
  )
}

function hasForbiddenMemberUpdateField(body: unknown): boolean {
  return (
    typeof body === 'object' &&
    body !== null &&
    !Array.isArray(body) &&
    Object.keys(body).some((key) => key !== 'status')
  )
}

function handleTaskError(
  error: unknown,
  response: Response<unknown, AuthenticatedLocals>,
  next: NextFunction,
) {
  if (error instanceof AssigneeNotFoundError) {
    return response.status(404).json({ error: 'Assignee not found' })
  }

  if (error instanceof InvalidAssigneeRoleError) {
    return response.status(403).json({ error: 'Managers may assign tasks only to Members' })
  }

  if (error instanceof TaskPermissionError) {
    return response.status(403).json({ error: 'Insufficient permissions' })
  }

  if (isPrismaErrorCode(error, 'P2034')) {
    return response.status(409).json({ error: 'Task update conflicted with another change; retry' })
  }

  return next(error)
}

type TaskHandler = RequestHandler<
  ParamsDictionary,
  unknown,
  unknown,
  ParsedQs,
  AuthenticatedLocals
>

export function createTaskRouter(
  taskStore: TaskStore,
  authenticate: TaskHandler,
): Router {
  const router = Router()

  router.use(authenticate)

  const createTask: TaskHandler = async (request, response, next) => {
    if (response.locals.role === 'MEMBER') {
      return response.status(403).json({ error: 'Members cannot create tasks' })
    }

    const parsed = createTaskSchema.safeParse(request.body)

    if (!parsed.success) {
      return response.status(400).json({ error: 'Invalid request body' })
    }

    try {
      const actor: TaskActor = {
        userId: response.locals.userId,
        role: response.locals.role,
      }
      const task = await taskStore.create(actor, parsed.data)
      return response.status(201).json({ task })
    } catch (error) {
      return handleTaskError(error, response, next)
    }
  }

  const listTasks: TaskHandler = async (request, response, next) => {
    const parsed = listQuerySchema.safeParse(request.query)

    if (!parsed.success) {
      return response.status(400).json({ error: 'Invalid query parameters' })
    }

    try {
      const { page, limit, ...filters } = parsed.data
      const actor: TaskActor = {
        userId: response.locals.userId,
        role: response.locals.role,
      }
      const result = await taskStore.list(actor, {
        ...filters,
        page,
        limit,
      })

      return response.status(200).json({
        tasks: result.tasks,
        pagination: {
          page,
          limit,
          total: result.total,
          totalPages: Math.ceil(result.total / limit),
        },
      })
    } catch (error) {
      return next(error)
    }
  }

  const getTask: TaskHandler = async (request, response, next) => {
    const parsedId = taskIdSchema.safeParse(request.params.id)

    if (!parsedId.success) {
      return response.status(400).json({ error: 'Invalid task ID' })
    }

    try {
      const actor: TaskActor = {
        userId: response.locals.userId,
        role: response.locals.role,
      }
      const task = await taskStore.findById(actor, parsedId.data)

      if (!task) {
        return response.status(404).json({ error: 'Task not found' })
      }

      return response.status(200).json({ task })
    } catch (error) {
      return next(error)
    }
  }

  const updateTask: TaskHandler = async (request, response, next) => {
    const parsedId = taskIdSchema.safeParse(request.params.id)

    if (!parsedId.success) {
      return response.status(400).json({ error: 'Invalid task ID' })
    }

    if (
      response.locals.role === 'MEMBER' &&
      hasForbiddenMemberUpdateField(request.body)
    ) {
      return response.status(403).json({ error: 'Members may only update task status' })
    }

    const parsedChanges =
      response.locals.role === 'MEMBER'
        ? memberUpdateSchema.safeParse(request.body)
        : updateTaskSchema.safeParse(request.body)

    if (!parsedChanges.success) {
      return response.status(400).json({ error: 'Invalid request body' })
    }

    try {
      const actor: TaskActor = {
        userId: response.locals.userId,
        role: response.locals.role,
      }
      const task = await taskStore.update(
        actor,
        parsedId.data,
        parsedChanges.data,
      )

      if (!task) {
        return response.status(404).json({ error: 'Task not found' })
      }

      return response.status(200).json({ task })
    } catch (error) {
      return handleTaskError(error, response, next)
    }
  }

  const deleteTask: TaskHandler = async (request, response, next) => {
    if (response.locals.role === 'MEMBER') {
      return response.status(403).json({ error: 'Members cannot delete tasks' })
    }

    const parsedId = taskIdSchema.safeParse(request.params.id)

    if (!parsedId.success) {
      return response.status(400).json({ error: 'Invalid task ID' })
    }

    try {
      const actor: TaskActor = {
        userId: response.locals.userId,
        role: response.locals.role,
      }
      const deleted = await taskStore.delete(actor, parsedId.data)

      if (!deleted) {
        return response.status(404).json({ error: 'Task not found' })
      }

      return response.status(204).end()
    } catch (error) {
      return handleTaskError(error, response, next)
    }
  }

  router.post('/', createTask)
  router.get('/', listTasks)
  router.get('/:id', getTask)
  router.patch('/:id', updateTask)
  router.delete('/:id', deleteTask)

  return router
}
