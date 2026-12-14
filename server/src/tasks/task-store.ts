import type { Prisma } from '../generated/prisma/client.js'
import { prisma } from '../lib/prisma.js'
import { AssigneeNotFoundError, InvalidAssigneeRoleError, TaskPermissionError } from './errors.js'
import type { TaskActor, TaskStore } from './types.js'

function taskScope(actor: TaskActor) {
  if (actor.role === 'MEMBER') {
    return { assigneeId: actor.userId }
  }

  if (actor.role === 'MANAGER') {
    return {}
  }

  return {}
}

function manageableTaskScope(actor: TaskActor) {
  if (actor.role === 'MANAGER') {
    return { createdById: actor.userId }
  }

  if (actor.role === 'MEMBER') {
    return { assigneeId: actor.userId }
  }

  return {}
}

async function validateAssignee(
  transaction: Prisma.TransactionClient,
  actor: TaskActor,
  assigneeId: string,
): Promise<void> {
  const assignee = await transaction.user.findUnique({
    where: { id: assigneeId },
    select: { id: true, role: true },
  })

  if (!assignee) {
    throw new AssigneeNotFoundError()
  }

  if (actor.role === 'MANAGER' && assignee.role !== 'MEMBER') {
    throw new InvalidAssigneeRoleError()
  }
}

export const prismaTaskStore: TaskStore = {
  create(actor, task) {
    if (actor.role === 'MEMBER') {
      throw new TaskPermissionError()
    }

    return prisma.$transaction(
      async (transaction) => {
        await validateAssignee(transaction, actor, task.assigneeId)
        const { assigneeId, ...taskData } = task
        return transaction.task.create({
          data: {
            ...taskData,
            createdById: actor.userId,
            assigneeId,
          },
        })
      },
      { isolationLevel: 'Serializable' },
    )
  },

  async list(actor, filters) {
    const where = {
      ...taskScope(actor),
      ...(filters.status ? { status: filters.status } : {}),
      ...(filters.priority ? { priority: filters.priority } : {}),
      ...(filters.search
        ? { title: { contains: filters.search, mode: 'insensitive' as const } }
        : {}),
    }
    const [tasks, total] = await Promise.all([
      prisma.task.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (filters.page - 1) * filters.limit,
        take: filters.limit,
      }),
      prisma.task.count({ where }),
    ])

    return { tasks, total }
  },

  findById(actor, id) {
    return prisma.task.findFirst({
      where: { id, ...taskScope(actor) },
    })
  },

  async update(actor, id, changes) {
    if (
      actor.role === 'MEMBER' &&
      Object.keys(changes).some((key) => key !== 'status')
    ) {
      throw new TaskPermissionError()
    }

    return prisma.$transaction(
      async (transaction) => {
        const where = { id, ...manageableTaskScope(actor) }
        const existingTask = await transaction.task.findFirst({
          where,
          select: { id: true },
        })

        if (!existingTask) {
          return null
        }

        if (changes.assigneeId) {
          await validateAssignee(transaction, actor, changes.assigneeId)
        }

        const result = await transaction.task.updateMany({
          where,
          data: changes,
        })

        if (result.count === 0) {
          return null
        }

        return transaction.task.findUnique({ where: { id } })
      },
      { isolationLevel: 'Serializable' },
    )
  },

  async delete(actor, id) {
    if (actor.role === 'MEMBER') {
      return false
    }

    const result = await prisma.task.deleteMany({
      where: { id, ...manageableTaskScope(actor) },
    })
    return result.count > 0
  },
}
