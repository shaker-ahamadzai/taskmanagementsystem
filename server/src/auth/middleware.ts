import type { RequestHandler } from 'express'
import type { ParamsDictionary } from 'express-serve-static-core'
import type { ParsedQs } from 'qs'
import { jwtVerify } from 'jose'
import type { AuthOptions, PublicUser, UserRole } from './types.js'

export type AuthenticatedLocals = {
  userId: string
  role: UserRole
  authenticatedUser: PublicUser
}

export type AuthenticatedHandler = RequestHandler<
  ParamsDictionary,
  unknown,
  unknown,
  ParsedQs,
  AuthenticatedLocals
>

const authCookieName = 'task_auth'
const tokenIssuer = 'task-management-api'

export function createAuthMiddleware(options: AuthOptions): AuthenticatedHandler {
  return async (request, response, next) => {
    const token = request.cookies?.[authCookieName]

    if (typeof token !== 'string') {
      return response.status(401).json({ error: 'Authentication required' })
    }

    let userId: string | undefined

    try {
      const { payload } = await jwtVerify(token, options.jwtSecret, {
        algorithms: ['HS256'],
        issuer: tokenIssuer,
      })

      userId = typeof payload.sub === 'string' ? payload.sub : undefined
    } catch {
      return response.status(401).json({ error: 'Authentication required' })
    }

    if (!userId) {
      return response.status(401).json({ error: 'Authentication required' })
    }

    const user = await options.userStore.findPublicById(userId)

    if (!user) {
      response.clearCookie(authCookieName, {
        httpOnly: true,
        secure: options.secureCookies,
        sameSite: 'lax',
        path: '/',
      })
      return response.status(401).json({ error: 'Authentication required' })
    }

    response.locals.userId = user.id
    response.locals.role = user.role
    response.locals.authenticatedUser = user
    return next()
  }
}

export function authorizeRoles(...allowedRoles: UserRole[]): AuthenticatedHandler {
  return (_request, response, next) => {
    if (!response.locals.userId || !response.locals.role) {
      return response.status(401).json({ error: 'Authentication required' })
    }

    if (!allowedRoles.includes(response.locals.role)) {
      return response.status(403).json({ error: 'Insufficient permissions' })
    }

    return next()
  }
}
