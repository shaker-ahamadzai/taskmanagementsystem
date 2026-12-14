import argon2 from 'argon2'
import type { CookieOptions } from 'express'
import { Router } from 'express'
import { SignJWT } from 'jose'
import { z } from 'zod'
import { createAuthMiddleware } from './middleware.js'
import type { AuthenticatedHandler } from './middleware.js'
import type { AuthOptions, AuthUser, PublicUser } from './types.js'

const authCookieName = 'task_auth'
const tokenLifetimeSeconds = 24 * 60 * 60
const tokenIssuer = 'task-management-api'

const registrationSchema = z
  .object({
    name: z.string().trim().min(1).max(100),
    email: z.string().trim().email().max(254).transform((email) => email.toLowerCase()),
    password: z.string().min(8).max(128),
  })
  .strict()

const loginSchema = z
  .object({
    email: z.string().trim().email().max(254).transform((email) => email.toLowerCase()),
    password: z.string().min(8).max(128),
  })
  .strict()

function toPublicUser(user: AuthUser): PublicUser {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  }
}

function isUniqueConstraintError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    error.code === 'P2002'
  )
}

function cookieOptions(secure: boolean): CookieOptions {
  return {
    httpOnly: true,
    secure,
    sameSite: 'lax',
    maxAge: tokenLifetimeSeconds * 1000,
    path: '/',
  }
}

async function createToken(userId: string, secret: Uint8Array): Promise<string> {
  return new SignJWT({})
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuer(tokenIssuer)
    .setSubject(userId)
    .setIssuedAt()
    .setExpirationTime(`${tokenLifetimeSeconds}s`)
    .sign(secret)
}

export function createAuthRouter(options: AuthOptions): Router {
  const router = Router()

  router.post('/register', async (request, response, next) => {
    const parsed = registrationSchema.safeParse(request.body)

    if (!parsed.success) {
      return response.status(400).json({ error: 'Invalid request body' })
    }

    const { name, email, password } = parsed.data

    if (await options.userStore.findByEmail(email)) {
      return response.status(409).json({ error: 'An account with this email already exists' })
    }

    const passwordHash = await argon2.hash(password, { type: argon2.argon2id })
    let user: AuthUser

    try {
      user = await options.userStore.create({
        name,
        email,
        password: passwordHash,
        role: 'MEMBER',
      })
    } catch (error) {
      if (isUniqueConstraintError(error)) {
        return response.status(409).json({ error: 'An account with this email already exists' })
      }

      return next(error)
    }

    const token = await createToken(user.id, options.jwtSecret)
    response.cookie(authCookieName, token, cookieOptions(options.secureCookies))

    return response.status(201).json({ user: toPublicUser(user) })
  })

  router.post('/login', async (request, response, next) => {
    const parsed = loginSchema.safeParse(request.body)

    if (!parsed.success) {
      return response.status(400).json({ error: 'Invalid request body' })
    }

    const { email, password } = parsed.data
    const user = await options.userStore.findByEmail(email)

    if (!user || !(await argon2.verify(user.password, password))) {
      return response.status(401).json({ error: 'Invalid email or password' })
    }

    const token = await createToken(user.id, options.jwtSecret)
    response.cookie(authCookieName, token, cookieOptions(options.secureCookies))

    return response.status(200).json({ user: toPublicUser(user) })
  })

  router.post('/logout', (_request, response) => {
    response.clearCookie(authCookieName, {
      httpOnly: true,
      secure: options.secureCookies,
      sameSite: 'lax',
      path: '/',
    })
    return response.status(204).end()
  })

  const getCurrentUser: AuthenticatedHandler = (_request, response) =>
    response.status(200).json({ user: response.locals.authenticatedUser })

  router.get('/me', createAuthMiddleware(options), getCurrentUser)

  return router
}
