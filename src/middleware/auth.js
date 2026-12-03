import { AppError } from '../utils/errors.js'

function extractBearerToken(req) {
  const header = req.headers.authorization
  if (!header || typeof header !== 'string') return null
  const match = /^Bearer\s+(.+)$/i.exec(header.trim())
  return match ? match[1].trim() : null
}

export function createAuthMiddleware({ getAnonClient, createUserClient }) {
  async function requireAuth(req, _res, next) {
    try {
      const token = extractBearerToken(req)
      if (!token) {
        return next(new AppError(401, 'Missing Bearer authentication token.', 'UNAUTHORIZED'))
      }

      const anonClient = getAnonClient()
      const { data, error } = await anonClient.auth.getUser(token)
      if (error || !data?.user) {
        return next(new AppError(401, 'Invalid or expired authentication token.', 'UNAUTHORIZED'))
      }

      req.accessToken = token
      req.user = data.user
      req.supabase = createUserClient(token)
      return next()
    } catch (err) {
      return next(err)
    }
  }

  async function requireAdmin(req, _res, next) {
    try {
      if (!req.user || !req.supabase) {
        return next(new AppError(401, 'Authentication required.', 'UNAUTHORIZED'))
      }

      const { data, error } = await req.supabase
        .from('admin_profiles')
        .select('id, email, full_name, role, is_active')
        .eq('id', req.user.id)
        .maybeSingle()

      if (error || !data || !data.is_active || !['admin', 'super_admin'].includes(data.role)) {
        return next(new AppError(403, 'Administrator access required.', 'FORBIDDEN'))
      }

      req.adminProfile = data
      return next()
    } catch (err) {
      return next(err)
    }
  }

  async function requireSuperAdmin(req, _res, next) {
    await requireAdmin(req, _res, (err) => {
      if (err) return next(err)
      if (req.adminProfile?.role !== 'super_admin') {
        return next(new AppError(403, 'Super administrator access required.', 'FORBIDDEN'))
      }
      return next()
    })
  }

  return { requireAuth, requireAdmin, requireSuperAdmin }
}
