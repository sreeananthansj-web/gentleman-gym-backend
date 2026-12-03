export class AppError extends Error {
  constructor(statusCode, message, code = 'APP_ERROR', details = undefined) {
    super(message)
    this.name = 'AppError'
    this.statusCode = statusCode
    this.code = code
    this.details = details
  }
}

export function mapSupabaseError(error, fallback = 'Database request failed.') {
  if (!error) return new AppError(500, fallback, 'INTERNAL_ERROR')
  if (error instanceof AppError) return error

  const code = String(error.code ?? '')
  const message = String(error.message ?? '')

  if (code === '42501' || /row-level security|permission denied/i.test(message)) {
    return new AppError(403, 'You do not have permission to perform this action.', 'FORBIDDEN')
  }
  if (code === 'PGRST301' || /jwt (expired|invalid)|invalid token/i.test(message)) {
    return new AppError(401, 'Authentication token is invalid or expired.', 'UNAUTHORIZED')
  }
  if (code === '23505') {
    return new AppError(409, 'A record with this unique value already exists.', 'CONFLICT')
  }
  if (code === '23503') {
    return new AppError(409, 'This record is referenced by another resource.', 'CONSTRAINT_CONFLICT')
  }
  if (code === '23514' || code === '22001' || code === '22023' || code === '22P02') {
    return new AppError(400, message || 'Invalid input values.', 'VALIDATION_ERROR')
  }
  if (code === 'PGRST116' || code === 'P0002') {
    return new AppError(404, 'Requested record was not found.', 'NOT_FOUND')
  }
  if (/rate limit|too many requests/i.test(message) || error.status === 429) {
    return new AppError(429, 'Too many requests. Please try again shortly.', 'RATE_LIMITED')
  }
  if (/invalid login credentials/i.test(message)) {
    return new AppError(401, 'Invalid email or password.', 'INVALID_CREDENTIALS')
  }
  if (/email not confirmed/i.test(message)) {
    return new AppError(403, 'Please confirm your email address before signing in.', 'EMAIL_NOT_CONFIRMED')
  }
  if (/already registered|user already exists/i.test(message)) {
    return new AppError(409, 'An account with this email already exists.', 'USER_EXISTS')
  }

  return new AppError(error.status && error.status >= 400 ? error.status : 500, fallback, 'UPSTREAM_ERROR')
}

export function unwrapSupabase(response, fallback) {
  if (response?.error) {
    throw mapSupabaseError(response.error, fallback)
  }
  return response?.data
}

export const asyncHandler = (fn) => (req, res, next) =>
  Promise.resolve(fn(req, res, next)).catch(next)
