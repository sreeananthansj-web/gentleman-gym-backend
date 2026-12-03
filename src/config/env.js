import 'dotenv/config'

function looksLikeSecretKey(key) {
  if (!key) return false
  if (key.startsWith('sb_secret_')) return true
  const parts = key.split('.')
  if (parts.length !== 3) return false
  try {
    const payload = JSON.parse(
      Buffer.from(parts[1].replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8'),
    )
    return payload?.role === 'service_role'
  } catch {
    return false
  }
}

export function loadEnv(source = process.env) {
  const nodeEnv = (source.NODE_ENV || 'development').trim()
  const port = Number(source.PORT || 10000)
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('PORT must be a valid TCP port number (1-65535).')
  }

  const supabaseUrl = (source.SUPABASE_URL || '').trim()
  const supabaseAnonKey = (source.SUPABASE_ANON_KEY || '').trim()

  if (!supabaseUrl || !/^https?:\/\//.test(supabaseUrl)) {
    throw new Error('SUPABASE_URL is required and must start with http:// or https://.')
  }
  if (!supabaseAnonKey || supabaseAnonKey.length < 20) {
    throw new Error('SUPABASE_ANON_KEY is required.')
  }
  if (looksLikeSecretKey(supabaseAnonKey)) {
    throw new Error(
      'Refusing to start: SUPABASE_ANON_KEY contains a privileged service_role / secret key. Use the anon/publishable key instead.',
    )
  }

  const rawOrigins = (source.CORS_ALLOWED_ORIGINS || 'http://localhost:5173').trim()
  const corsAllowedOrigins = rawOrigins
    .split(',')
    .map((origin) => origin.trim().replace(/\/$/, ''))
    .filter(Boolean)

  if (nodeEnv === 'production' && corsAllowedOrigins.includes('*')) {
    throw new Error('CORS_ALLOWED_ORIGINS must not contain "*" in production.')
  }

  const frontendUrl = (source.FRONTEND_URL || corsAllowedOrigins[0] || 'http://localhost:5173')
    .trim()
    .replace(/\/$/, '')

  const trustProxyRaw = (source.TRUST_PROXY ?? '1').toString().trim()
  const trustProxy =
    trustProxyRaw === 'false' || trustProxyRaw === '0'
      ? false
      : /^\d+$/.test(trustProxyRaw)
        ? Number(trustProxyRaw)
        : true

  return {
    nodeEnv,
    isProduction: nodeEnv === 'production',
    port,
    supabaseUrl,
    supabaseAnonKey,
    corsAllowedOrigins,
    frontendUrl,
    trustProxy,
    logLevel: (source.LOG_LEVEL || 'info').trim().toLowerCase(),
  }
}
