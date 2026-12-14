import 'dotenv/config'
import cors from 'cors'
import cookieParser from 'cookie-parser'
import express from 'express'
import type { ErrorRequestHandler } from 'express'
import { getAuthConfig } from './auth/config.js'
import { createAuthMiddleware } from './auth/middleware.js'
import { createAuthRouter } from './auth/routes.js'
import type { AuthOptions } from './auth/types.js'
import { prismaUserStore } from './auth/user-store.js'
import { createAdminRouter } from './admin/routes.js'
import { createTeamRouter } from './team/routes.js'
import { createTaskRouter } from './tasks/routes.js'
import { prismaTaskStore } from './tasks/task-store.js'
import type { TaskStore } from './tasks/types.js'

type AppOptions = Partial<AuthOptions> & {
  taskStore?: TaskStore
}

export function createApp(options: AppOptions = {}) {
  const defaults = getAuthConfig()
  const authOptions: AuthOptions = {
    userStore: options.userStore ?? prismaUserStore,
    jwtSecret: options.jwtSecret ?? defaults.jwtSecret,
    secureCookies: options.secureCookies ?? defaults.secureCookies,
  }
  const authenticate = createAuthMiddleware(authOptions)
  const app = express()

  app.use(
    cors({
      origin: process.env.CLIENT_ORIGIN ?? 'http://localhost:5173',
      credentials: true,
    }),
  )
  app.use(cookieParser())
  app.use(express.json({ limit: '10kb' }))

  app.get('/api/health', (_request, response) => {
    response.json({ status: 'ok' })
  })

  app.use('/api/auth', createAuthRouter(authOptions))
  app.use('/api/admin', createAdminRouter(authOptions))
  app.use('/api/team', createTeamRouter(authOptions))
  app.use(
    '/api/tasks',
    createTaskRouter(
      options.taskStore ?? prismaTaskStore,
      authenticate,
    ),
  )

  const errorHandler: ErrorRequestHandler = (error, _request, response, next) => {
    if (response.headersSent) {
      return next(error)
    }

    if (
      typeof error === 'object' &&
      error !== null &&
      'type' in error &&
      error.type === 'entity.parse.failed'
    ) {
      return response.status(400).json({ error: 'Invalid JSON body' })
    }

    console.error('Unhandled API error', error)
    return response.status(500).json({ error: 'Internal server error' })
  }

  app.use(errorHandler)

  return app
}

export const app = createApp()
