import { prisma } from '../lib/prisma.js'
import { LastAdminError } from '../admin/errors.js'
import type { AuthUserStore } from './types.js'

const publicUserSelect = {
  id: true,
  name: true,
  email: true,
  role: true,
  createdAt: true,
  updatedAt: true,
}

export const prismaUserStore: AuthUserStore = {
  findByEmail(email) {
    return prisma.user.findUnique({ where: { email } })
  },

  create(user) {
    return prisma.user.create({ data: user })
  },

  findPublicById(id) {
    return prisma.user.findUnique({
      where: { id },
      select: publicUserSelect,
    })
  },

  listPublicUsers() {
    return prisma.user.findMany({
      select: publicUserSelect,
      orderBy: [{ createdAt: 'asc' }, { email: 'asc' }],
    })
  },

  updateRole(id, role) {
    return prisma.$transaction(
      async (transaction) => {
        const currentUser = await transaction.user.findUnique({
          where: { id },
          select: { id: true, role: true },
        })

        if (!currentUser) {
          return null
        }

        if (currentUser.role === 'ADMIN' && role !== 'ADMIN') {
          const adminCount = await transaction.user.count({ where: { role: 'ADMIN' } })

          if (adminCount <= 1) {
            throw new LastAdminError()
          }
        }

        return transaction.user.update({
          where: { id },
          data: { role },
          select: publicUserSelect,
        })
      },
      { isolationLevel: 'Serializable' },
    )
  },
}
