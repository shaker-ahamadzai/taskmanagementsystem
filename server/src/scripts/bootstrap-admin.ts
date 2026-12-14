import 'dotenv/config'
import { z } from 'zod'
import { bootstrapFirstAdmin } from '../admin/bootstrap.js'
import type { FirstAdminStore } from '../admin/bootstrap.js'
import { AdminAlreadyExistsError, BootstrapUserNotFoundError } from '../admin/errors.js'
import { prisma } from '../lib/prisma.js'

const emailSchema = z.string().trim().email().max(254).transform((email) => email.toLowerCase())

const bootstrapStore: FirstAdminStore = {
  transaction(operation) {
    return prisma.$transaction(
      (transaction) =>
        operation({
          countAdmins: () => transaction.user.count({ where: { role: 'ADMIN' } }),
          findUserByEmail: (email) =>
            transaction.user.findUnique({
              where: { email },
              select: { id: true, email: true },
            }),
          promoteToAdmin: (id) =>
            transaction.user.update({
              where: { id },
              data: { role: 'ADMIN' },
              select: {
                id: true,
                name: true,
                email: true,
                role: true,
                createdAt: true,
                updatedAt: true,
              },
            }),
        }),
      { isolationLevel: 'Serializable' },
    )
  },
}

async function main(): Promise<void> {
  const args = process.argv.slice(2)

  if (args.length !== 1) {
    console.error('Usage: npm run admin:bootstrap -- <existing-user-email>')
    process.exitCode = 1
    return
  }

  const parsedEmail = emailSchema.safeParse(args[0])

  if (!parsedEmail.success) {
    console.error('A valid existing user email is required.')
    process.exitCode = 1
    return
  }

  try {
    const user = await bootstrapFirstAdmin(bootstrapStore, parsedEmail.data)
    console.log(`Promoted existing account ${user.email} to ADMIN.`)
  } catch (error) {
    if (error instanceof AdminAlreadyExistsError) {
      console.error('Bootstrap refused: an ADMIN account already exists.')
    } else if (error instanceof BootstrapUserNotFoundError) {
      console.error('Bootstrap refused: no existing account matches that email.')
    } else if (
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      error.code === 'P2034'
    ) {
      console.error('Bootstrap conflicted with another role update. Check Admin status and retry if appropriate.')
    } else {
      const errorName = error instanceof Error ? error.name : 'UnknownError'
      console.error(`Bootstrap failed (${errorName}). Check the local database setup; credentials were not printed.`)
    }
    process.exitCode = 1
  } finally {
    await prisma.$disconnect()
  }
}

await main()
