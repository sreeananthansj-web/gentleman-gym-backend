import crypto from 'node:crypto'
import cors from 'cors'
import express from 'express'
import helmet from 'helmet'
import { createSupabaseClients } from './config/supabase.js'
import { createAuthMiddleware } from './middleware/auth.js'
import { createErrorHandler, notFoundHandler } from './middleware/errorHandler.js'
import { createRateLimiters } from './middleware/rateLimit.js'
import { createAuthRouter } from './routes/auth.js'
import { createEnquiriesRouter } from './routes/enquiries.js'
import { createFaqsRouter } from './routes/faqs.js'
import { createGalleryRouter } from './routes/gallery.js'
import { createHealthRouter } from './routes/health.js'
import { createMembersRouter } from './routes/members.js'
import { createMembershipsRouter } from './routes/memberships.js'
import { createTrainersRouter } from './routes/trainers.js'
import { AppError } from './utils/errors.js'
import { createLogger } from './utils/logger.js'

export function createApp({ env, supabaseClients, logger: customLogger } = {}) {
  const logger = customLogger || createLogger(env.logLevel)
  const clients =
    supabaseClients ||
    createSupabaseClients({
      supabaseUrl: env.supabaseUrl,
      supabaseAnonKey: env.supabaseAnonKey,
    })

  const { getAnonClient, createUserClient } = clients
  const { requireAuth, requireAdmin } = createAuthMiddleware({ getAnonClient, createUserClient })
  const { apiLimiter, authLimiter, enquiryLimiter } = createRateLimiters()

  const app = express()
  app.disable('x-powered-by')
  app.set('trust proxy', env.trustProxy)

  // Mount health check before global security/CORS/body-parsing middleware so probes never get blocked or delayed.
  app.use('/health', createHealthRouter())

  app.use(helmet())

  const allowedOrigins = new Set(env.corsAllowedOrigins)
  app.use(
    cors({
      origin(origin, callback) {
        if (!origin) return callback(null, true)
        const normalized = origin.replace(/\/$/, '')
        if (allowedOrigins.has(normalized)) return callback(null, true)
        return callback(new AppError(403, 'Origin not allowed by CORS.', 'CORS_FORBIDDEN'))
      },
      methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization'],
      credentials: true,
      maxAge: 86400,
    }),
  )

  app.use(express.json({ limit: '100kb' }))

  app.use((req, res, next) => {
    const start = Date.now()
    req.requestId = crypto.randomUUID()
    res.setHeader('X-Request-Id', req.requestId)
    res.on('finish', () => {
      logger.info('HTTP request completed', {
        requestId: req.requestId,
        method: req.method,
        path: req.originalUrl,
        statusCode: res.statusCode,
        durationMs: Date.now() - start,
      })
    })
    next()
  })

  app.use('/api', apiLimiter)

  app.use(
    '/api/auth',
    createAuthRouter({ env, getAnonClient, createUserClient, requireAuth, authLimiter }),
  )
  app.use(
    '/api/enquiries',
    createEnquiriesRouter({ getAnonClient, requireAuth, requireAdmin, enquiryLimiter }),
  )
  app.use('/api/members', createMembersRouter({ requireAuth, requireAdmin }))
  app.use(
    '/api/memberships',
    createMembershipsRouter({ getAnonClient, requireAuth, requireAdmin }),
  )
  app.use('/api/trainers', createTrainersRouter({ getAnonClient, requireAuth, requireAdmin }))
  app.use('/api/gallery', createGalleryRouter({ getAnonClient, requireAuth, requireAdmin }))
  app.use('/api/faqs', createFaqsRouter({ getAnonClient, requireAuth, requireAdmin }))

  app.use(notFoundHandler)
  app.use(createErrorHandler(logger, env.isProduction))

  return app
}
