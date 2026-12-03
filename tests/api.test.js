import test from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import { PassThrough } from 'node:stream'
import { createApp } from '../src/app.js'
import { loadEnv } from '../src/config/env.js'
import { redactObject } from '../src/utils/logger.js'

const TEST_ENV = loadEnv({
  NODE_ENV: 'test',
  PORT: '10000',
  SUPABASE_URL: 'https://example-project.supabase.co',
  SUPABASE_ANON_KEY: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJyb2xlIjoiYW5vbiJ9.mock-signature-value',
  CORS_ALLOWED_ORIGINS: 'http://localhost:5173,https://gentleman-gym.vercel.app',
  FRONTEND_URL: 'https://gentleman-gym.vercel.app',
  LOG_LEVEL: 'error',
})

function createQueryChain(result) {
  const chain = {
    select: () => chain,
    insert: () => chain,
    update: () => chain,
    delete: () => chain,
    eq: () => chain,
    or: () => chain,
    order: () => chain,
    limit: () => chain,
    range: () => chain,
    single: () => Promise.resolve(result),
    maybeSingle: () => Promise.resolve(result),
    then: (resolve, reject) => Promise.resolve(result).then(resolve, reject),
  }
  return chain
}

function createMockSupabaseClients() {
  const tokenUsers = {
    'valid-user-token': {
      id: '11111111-1111-4111-8111-111111111111',
      email: 'member@example.com',
      email_confirmed_at: '2026-11-25T10:00:00Z',
    },
    'valid-admin-token': {
      id: '22222222-2222-4222-8222-222222222222',
      email: 'admin@gentlemangym.com',
      email_confirmed_at: '2026-11-25T10:00:00Z',
    },
  }

  const anonClient = {
    auth: {
      async getUser(token) {
        const user = tokenUsers[token]
        if (!user) return { data: { user: null }, error: { message: 'Invalid JWT' } }
        return { data: { user }, error: null }
      },
      async signUp({ email }) {
        return {
          data: {
            user: { id: '33333333-3333-4333-8333-333333333333', email, identities: [{ id: '1' }] },
            session: null,
          },
          error: null,
        }
      },
    },
    rpc: async (fnName) => {
      if (fnName === 'submit_enquiry') return { data: { ok: true }, error: null }
      return { data: null, error: null }
    },
    from: (table) => {
      if (table === 'trainers') {
        return createQueryChain({
          data: [{ id: 't1', name: 'Head Trainer', title: 'Bodybuilding', is_active: true }],
          error: null,
        })
      }
      if (table === 'faqs') {
        return createQueryChain({
          data: [{ id: 'f1', question: 'Where?', answer: 'Thellukuzhi', is_active: true }],
          error: null,
        })
      }
      return createQueryChain({ data: [], error: null })
    },
  }

  const createUserClient = (token) => {
    const isAdmin = token === 'valid-admin-token'
    return {
      auth: {
        signOut: async () => ({ error: null }),
        updateUser: async () => ({ data: {}, error: null }),
      },
      rpc: async (fnName) => {
        if (fnName === 'admin_enquiry_stats') {
          return { data: { total: 4, by_status: {}, by_goal: {}, monthly: [] }, error: null }
        }
        return { data: null, error: null }
      },
      from: (table) => {
        if (table === 'admin_profiles') {
          return createQueryChain({
            data: isAdmin
              ? {
                  id: tokenUsers[token].id,
                  email: 'admin@gentlemangym.com',
                  full_name: 'Admin',
                  role: 'super_admin',
                  is_active: true,
                }
              : null,
            error: null,
          })
        }
        if (table === 'user_profiles') {
          return createQueryChain({
            data: !isAdmin
              ? {
                  id: tokenUsers[token].id,
                  full_name: 'Sree',
                  email: 'member@example.com',
                  phone: '9895979950',
                  role: 'user',
                }
              : null,
            error: null,
          })
        }
        if (table === 'members') {
          return createQueryChain({
            data: [{ id: 'm1', full_name: 'Member One', membership_status: 'active' }],
            count: 1,
            error: null,
          })
        }
        return createQueryChain({ data: [], count: 0, error: null })
      },
    }
  }

  return {
    getAnonClient: () => anonClient,
    createUserClient,
  }
}

async function invokeApp(app, path, { method = 'GET', headers = {}, body = undefined } = {}) {
  const reqSocket = new PassThrough()
  reqSocket.remoteAddress = '127.0.0.1'

  const req = new http.IncomingMessage(reqSocket)
  req._read = () => {}
  req.method = method
  req.url = path

  const normalizedHeaders = {}
  for (const [k, v] of Object.entries(headers)) {
    normalizedHeaders[k.toLowerCase()] = v
  }

  let rawBody = null
  if (body !== undefined) {
    rawBody = typeof body === 'string' ? body : JSON.stringify(body)
    normalizedHeaders['content-length'] = String(Buffer.byteLength(rawBody))
  }
  req.headers = normalizedHeaders

  const resSocket = new PassThrough()
  const res = new http.ServerResponse(req)
  const chunks = []
  res.assignSocket(resSocket)
  resSocket.write = (chunk, encoding, cb) => {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk, encoding))
    if (typeof encoding === 'function') encoding()
    else if (typeof cb === 'function') cb()
    return true
  }

  const finished = new Promise((resolve, reject) => {
    res.on('finish', () => {
      const rawResponse = Buffer.concat(chunks).toString('utf8')
      const separatorIdx = rawResponse.indexOf('\r\n\r\n')
      const bodyText = separatorIdx >= 0 ? rawResponse.slice(separatorIdx + 4) : ''
      resolve({
        status: res.statusCode,
        headers: res.getHeaders(),
        text: bodyText,
        json: () => JSON.parse(bodyText || '{}'),
      })
    })
    res.on('error', reject)
  })

  if (rawBody !== null) req.push(rawBody)
  req.push(null)

  app(req, res)
  return finished
}

function createTestApp() {
  return createApp({ env: TEST_ENV, supabaseClients: createMockSupabaseClients() })
}

test('loadEnv rejects privileged service_role keys', () => {
  const serviceJwt = `header.${Buffer.from(JSON.stringify({ role: 'service_role' })).toString('base64url')}.sig`
  assert.throws(
    () =>
      loadEnv({
        SUPABASE_URL: 'https://example.supabase.co',
        SUPABASE_ANON_KEY: serviceJwt,
      }),
    /service_role/i,
  )
  assert.throws(
    () =>
      loadEnv({
        SUPABASE_URL: 'https://example.supabase.co',
        SUPABASE_ANON_KEY: 'sb_secret_abcdefghijklmnopqrstuvwxyz',
      }),
    /service_role/i,
  )
})

test('redactObject strips passwords, tokens, and authorization headers', () => {
  const sanitized = redactObject({
    password: 'super-secret-password',
    accessToken: 'jwt-value',
    headers: { authorization: 'Bearer abc.def.ghi' },
    safe: 'ok',
  })
  assert.equal(sanitized.password, '[REDACTED]')
  assert.equal(sanitized.accessToken, '[REDACTED]')
  assert.equal(sanitized.headers.authorization, '[REDACTED]')
  assert.equal(sanitized.safe, 'ok')
})

test('GET /health returns 200 ok without auth', async () => {
  const app = createTestApp()
  const res = await invokeApp(app, '/health')
  assert.equal(res.status, 200)
  const body = res.json()
  assert.equal(body.status, 'ok')
  assert.equal(body.service, 'gentleman-gym-api')
})

test('GET /health is not blocked by CORS or other global middleware', async () => {
  const app = createTestApp()
  for (const origin of ['https://unknown-origin.example.com', 'null']) {
    const res = await invokeApp(app, '/health', {
      headers: { Origin: origin },
    })
    assert.equal(res.status, 200, `Expected 200 for /health with Origin: ${origin}`)
    assert.equal(res.json().status, 'ok')
  }
})

test('Live Express server listening on 0.0.0.0 responds promptly to GET /health', async () => {
  const app = createTestApp()
  const server = await new Promise((resolve, reject) => {
    const s = app.listen(0, '0.0.0.0', () => resolve(s))
    s.on('error', reject)
  })

  try {
    const address = server.address()
    assert.equal(address.address, '0.0.0.0')
    assert.ok(address.port > 0)

    const start = performance.now()
    const res = await fetch(`http://127.0.0.1:${address.port}/health`, {
      headers: {
        'User-Agent': 'Render/1.0',
        Origin: 'https://render-healthcheck.example.com',
      },
      signal: AbortSignal.timeout(2000),
    })
    const elapsedMs = performance.now() - start

    assert.equal(res.status, 200)
    assert.ok(elapsedMs < 2000, `Expected prompt /health response, took ${elapsedMs}ms`)
    const body = await res.json()
    assert.equal(body.status, 'ok')
    assert.equal(body.service, 'gentleman-gym-api')
  } finally {
    server.closeAllConnections?.()
    await new Promise((resolve) => server.close(resolve))
  }
})

test('CORS allows configured Vercel origin and rejects unknown origins', async () => {
  const app = createTestApp()
  const allowed = await invokeApp(app, '/api/trainers/public', {
    headers: { Origin: 'https://gentleman-gym.vercel.app' },
  })
  assert.equal(allowed.status, 200)
  assert.equal(
    allowed.headers['access-control-allow-origin'],
    'https://gentleman-gym.vercel.app',
  )

  const blocked = await invokeApp(app, '/api/trainers/public', {
    headers: { Origin: 'https://evil.example.com' },
  })
  assert.equal(blocked.status, 403)
})

test('Public endpoints work and validate payloads strictly', async () => {
  const app = createTestApp()
  const trainersRes = await invokeApp(app, '/api/trainers/public')
  assert.equal(trainersRes.status, 200)
  assert.equal(trainersRes.json().rows.length, 1)

  const badEnquiry = await invokeApp(app, '/api/enquiries', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: { name: 'A', phone: '123', goal: '' },
  })
  assert.equal(badEnquiry.status, 400)

  const goodEnquiry = await invokeApp(app, '/api/enquiries', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: {
      name: 'Rahul Nair',
      phone: '+91 9895979950',
      goal: 'Strength training',
      message: 'Morning batch details please',
    },
  })
  assert.equal(goodEnquiry.status, 201)
})

test('Admin routes reject unauthenticated (401) and normal users (403), allow admins (200)', async () => {
  const app = createTestApp()
  const noToken = await invokeApp(app, '/api/members')
  assert.equal(noToken.status, 401)

  const normalUser = await invokeApp(app, '/api/members', {
    headers: { Authorization: 'Bearer valid-user-token' },
  })
  assert.equal(normalUser.status, 403)

  const normalUserStats = await invokeApp(app, '/api/enquiries/stats', {
    headers: { Authorization: 'Bearer valid-user-token' },
  })
  assert.equal(normalUserStats.status, 403)

  const adminRes = await invokeApp(app, '/api/members', {
    headers: { Authorization: 'Bearer valid-admin-token' },
  })
  assert.equal(adminRes.status, 200)
  assert.equal(adminRes.json().count, 1)
})

test('Authenticated member can read and update own profile via /api/auth/me', async () => {
  const app = createTestApp()
  const meRes = await invokeApp(app, '/api/auth/me', {
    headers: { Authorization: 'Bearer valid-user-token' },
  })
  assert.equal(meRes.status, 200)
  const meBody = meRes.json()
  assert.equal(meBody.accountType, 'user')
  assert.equal(meBody.profile.full_name, 'Sree')

  const patchBad = await invokeApp(app, '/api/auth/me', {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Authorization: 'Bearer valid-user-token',
    },
    body: { fullName: 'A', phone: 'bad' },
  })
  assert.equal(patchBad.status, 400)

  const patchGood = await invokeApp(app, '/api/auth/me', {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Authorization: 'Bearer valid-user-token',
    },
    body: { fullName: 'Sree Ananthan', phone: '9895979950' },
  })
  assert.equal(patchGood.status, 200)
})

test('loadEnv requires SUPABASE_URL and SUPABASE_ANON_KEY', () => {
  assert.throws(() => loadEnv({}), /SUPABASE_URL/i)
  assert.throws(
    () => loadEnv({ SUPABASE_URL: 'https://example.supabase.co' }),
    /SUPABASE_ANON_KEY/i,
  )
})

test('All public content routes and 404 handler respond correctly', async () => {
  const app = createTestApp()
  for (const path of [
    '/api/memberships/public',
    '/api/trainers/public',
    '/api/gallery/public',
    '/api/gallery/categories',
    '/api/faqs/public',
  ]) {
    const res = await invokeApp(app, path)
    assert.equal(res.status, 200, `Expected 200 for ${path}`)
    assert.ok(Array.isArray(res.json().rows), `Expected rows array for ${path}`)
  }

  const missing = await invokeApp(app, '/api/does-not-exist')
  assert.equal(missing.status, 404)
  assert.equal(missing.json().error.code, 'NOT_FOUND')
})

test('All admin resource collections enforce 401/403/200 consistently', async () => {
  const app = createTestApp()
  for (const path of [
    '/api/enquiries',
    '/api/members',
    '/api/memberships',
    '/api/trainers',
    '/api/gallery',
    '/api/faqs',
  ]) {
    const unauth = await invokeApp(app, path)
    assert.equal(unauth.status, 401, `Expected 401 for ${path}`)

    const userRes = await invokeApp(app, path, {
      headers: { Authorization: 'Bearer valid-user-token' },
    })
    assert.equal(userRes.status, 403, `Expected 403 for normal user on ${path}`)

    const adminRes = await invokeApp(app, path, {
      headers: { Authorization: 'Bearer valid-admin-token' },
    })
    assert.equal(adminRes.status, 200, `Expected 200 for admin on ${path}`)
  }
})
