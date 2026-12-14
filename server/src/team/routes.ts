import { Router } from 'express'
import { authorizeRoles, createAuthMiddleware } from '../auth/middleware.js'
import type { AuthOptions } from '../auth/types.js'

export function createTeamRouter(options: AuthOptions): Router {
  const router = Router()

  router.use(
    createAuthMiddleware(options),
    authorizeRoles('ADMIN', 'MANAGER'),
  )

  router.get('/users', async (_request, response, next) => {
    try {
      const users = await options.userStore.listPublicUsers()
      return response.status(200).json({
        users: users.map(({ id, name, role }) => ({ id, name, role })),
      })
    } catch (error) {
      return next(error)
    }
  })

  return router
}
