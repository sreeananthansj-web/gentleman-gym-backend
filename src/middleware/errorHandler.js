import { AppError } from '../utils/errors.js'

export function notFoundHandler(req, _res, next) {
  next(new AppError(404, `Route ${req.method} ${req.originalUrl} not found.`, 'NOT_FOUND'))
}

export function createErrorHandler(logger, isProduction) {
  return (err, req, res, _next) => {
    const isAppError = err instanceof AppError
    const statusCode = isAppError ? err.statusCode : err.statusCode || 500
    const code = isAppError ? err.code : 'INTERNAL_ERROR'
    const message =
      statusCode >= 500 && isProduction && !isAppError
        ? 'An unexpected server error occurred.'
        : err.message || 'An unexpected error occurred.'

    if (statusCode >= 500) {
      logger.error('Unhandled request error', {
        requestId: req.requestId,
        method: req.method,
        path: req.originalUrl,
        statusCode,
        code,
        errorMessage: err.message,
      })
    } else {
      logger.warn('Request error', {
        requestId: req.requestId,
        method: req.method,
        path: req.originalUrl,
        statusCode,
        code,
      })
    }

    const body = {
      error: {
        code,
        message,
        ...(isAppError && err.details ? { details: err.details } : {}),
      },
    }

    res.status(statusCode).json(body)
  }
}
