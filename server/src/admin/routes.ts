import argon2 from 'argon2'
import { Router } from 'express'
import type { RequestHandler } from 'express'
import type { ParamsDictionary } from 'express-serve-static-core'
import type { ParsedQs } from 'qs'
import { z } from 'zod'
import { authorizeRoles, createAuthMiddleware } from '../auth/middleware.js'
import type { AuthenticatedLocals } from '../auth/middleware.js'
import type { AuthOptions, AuthUser, PublicUser } from '../auth/types.js'
import { userRoles } from '../auth/types.js'
import { LastAdminError } from './errors.js'

const createUserSchema = z
  .object({
    name: z.string().trim().min(1).max(100),
    email: z.string().trim().email().max(254).transform((email) => email.toLowerCase()),
    password: z.string().min(8).max(128),
  })
  .strict()

const roleChangeSchema = z
  .object({
    role: z.enum(userRoles),
  })
  .strict()

const userIdSchema = z.string().uuid()

type AdminHandler = RequestHandler<
  ParamsDictionary,
  unknown,
  unknown,
  ParsedQs,
  AuthenticatedLocals
>

function toPublicUser(user: AuthUser | PublicUser): PublicUser {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  }
}

function isPrismaErrorCode(error: unknown, code: string): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    error.code === code
  )
}

export function createAdminRouter(options: AuthOptions): Router {
  const router = Router()

  router.use(createAuthMiddleware(options), authorizeRoles('ADMIN'))

  const listUsers: AdminHandler = async (_request, response, next) => {
    try {
      const users = await options.userStore.listPublicUsers()
      return response.status(200).json({ users })
    } catch (error) {
      return next(error)
    }
  }

  const createAccount = (role: 'MANAGER' | 'MEMBER'): AdminHandler =>
    async (request, response, next) => {
      const parsed = createUserSchema.safeParse(request.body)

      if (!parsed.success) {
        return response.status(400).json({ error: 'Invalid request body' })
      }

      const { name, email, password } = parsed.data

      if (await options.userStore.findByEmail(email)) {
        return response.status(409).json({ error: 'An account with this email already exists' })
      }

      const passwordHash = await argon2.hash(password, { type: argon2.argon2id })

      try {
        const user = await options.userStore.create({
          name,
          email,
          password: passwordHash,
          role,
        })
        return response.status(201).json({ user: toPublicUser(user) })
      } catch (error) {
        if (isPrismaErrorCode(error, 'P2002')) {
          return response.status(409).json({ error: 'An account with this email already exists' })
        }

        return next(error)
      }
    }

  const changeRole: AdminHandler = async (request, response, next) => {
    const parsedId = userIdSchema.safeParse(request.params.id)
    const parsedBody = roleChangeSchema.safeParse(request.body)

    if (!parsedId.success || !parsedBody.success) {
      return response.status(400).json({ error: 'Invalid request' })
    }

    try {
      const user = await options.userStore.updateRole(parsedId.data, parsedBody.data.role)

      if (!user) {
        return response.status(404).json({ error: 'User not found' })
      }

      return response.status(200).json({ user })
    } catch (error) {
      if (error instanceof LastAdminError) {
        return response.status(409).json({ error: 'Cannot demote the last administrator' })
      }

      if (isPrismaErrorCode(error, 'P2034')) {
        return response.status(409).json({ error: 'Role change conflicted with another update; retry' })
      }

      return next(error)
    }
  }

  router.get('/users', listUsers)
  router.post('/users/managers', createAccount('MANAGER'))
  router.post('/users/members', createAccount('MEMBER'))
  router.patch('/users/:id/role', changeRole)

  return router
}
