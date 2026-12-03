import { Router } from 'express'
import { AppError, asyncHandler, mapSupabaseError, unwrapSupabase } from '../utils/errors.js'
import { authSchemas, validateBody } from '../utils/validation.js'

const USER_PROFILE_COLUMNS = 'id, full_name, email, phone, role, created_at, updated_at'
const ADMIN_PROFILE_COLUMNS = 'id, email, full_name, role, is_active, created_at'

export function createAuthRouter({
  env,
  getAnonClient,
  createUserClient,
  requireAuth,
  authLimiter,
}) {
  const router = Router()

  router.post(
    '/register',
    authLimiter,
    validateBody(authSchemas.register),
    asyncHandler(async (req, res) => {
      const { fullName, email, phone, password } = req.validatedBody
      const anonClient = getAnonClient()

      const { data, error } = await anonClient.auth.signUp({
        email,
        password,
        options: {
          emailRedirectTo: `${env.frontendUrl}/login`,
          data: {
            full_name: fullName,
            phone,
            signup_source: 'public_website',
          },
        },
      })

      if (error) {
        throw mapSupabaseError(error, 'Could not register account.')
      }

      if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
        throw new AppError(409, 'An account with this email already exists.', 'USER_EXISTS')
      }

      res.status(201).json({
        user: data.user ? { id: data.user.id, email: data.user.email } : null,
        needsEmailConfirmation: !data.session,
        session: data.session
          ? {
              accessToken: data.session.access_token,
              refreshToken: data.session.refresh_token,
              expiresAt: data.session.expires_at,
            }
          : null,
      })
    }),
  )

  router.post(
    '/login',
    authLimiter,
    validateBody(authSchemas.login),
    asyncHandler(async (req, res) => {
      const { email, password } = req.validatedBody
      const anonClient = getAnonClient()

      const { data, error } = await anonClient.auth.signInWithPassword({ email, password })
      if (error || !data?.session || !data?.user) {
        throw mapSupabaseError(error, 'Invalid email or password.')
      }

      const userClient = createUserClient(data.session.access_token)
      const [{ data: adminProfile }, { data: userProfile }] = await Promise.all([
        userClient
          .from('admin_profiles')
          .select(ADMIN_PROFILE_COLUMNS)
          .eq('id', data.user.id)
          .maybeSingle(),
        userClient
          .from('user_profiles')
          .select(USER_PROFILE_COLUMNS)
          .eq('id', data.user.id)
          .maybeSingle(),
      ])

      const accountType =
        adminProfile && adminProfile.is_active ? adminProfile.role : userProfile ? 'user' : 'user'

      res.status(200).json({
        accountType,
        user: { id: data.user.id, email: data.user.email },
        profile: adminProfile?.is_active ? adminProfile : userProfile ?? null,
        session: {
          accessToken: data.session.access_token,
          refreshToken: data.session.refresh_token,
          expiresAt: data.session.expires_at,
        },
      })
    }),
  )

  router.post(
    '/refresh',
    authLimiter,
    validateBody(authSchemas.refresh),
    asyncHandler(async (req, res) => {
      const { refreshToken } = req.validatedBody
      const anonClient = getAnonClient()
      const { data, error } = await anonClient.auth.refreshSession({
        refresh_token: refreshToken,
      })
      if (error || !data?.session) {
        throw mapSupabaseError(error, 'Could not refresh authentication session.')
      }

      res.status(200).json({
        session: {
          accessToken: data.session.access_token,
          refreshToken: data.session.refresh_token,
          expiresAt: data.session.expires_at,
        },
      })
    }),
  )

  router.post(
    '/forgot-password',
    authLimiter,
    validateBody(authSchemas.forgotPassword),
    asyncHandler(async (req, res) => {
      const { email } = req.validatedBody
      const anonClient = getAnonClient()

      const { error } = await anonClient.auth.resetPasswordForEmail(email, {
        redirectTo: `${env.frontendUrl}/reset-password`,
      })
      if (error) {
        throw mapSupabaseError(error, 'Could not initiate password reset.')
      }

      res.status(200).json({
        ok: true,
        message: 'If an account exists for that email, a password reset link has been sent.',
      })
    }),
  )

  router.post(
    '/reset-password',
    authLimiter,
    requireAuth,
    validateBody(authSchemas.resetPassword),
    asyncHandler(async (req, res) => {
      const { password } = req.validatedBody
      const { error } = await req.supabase.auth.updateUser({ password })
      if (error) {
        throw mapSupabaseError(error, 'Could not update password.')
      }
      res.status(200).json({ ok: true, message: 'Password updated successfully.' })
    }),
  )

  router.post(
    '/logout',
    requireAuth,
    asyncHandler(async (req, res) => {
      const { error } = await req.supabase.auth.signOut()
      if (error) {
        throw mapSupabaseError(error, 'Could not sign out.')
      }
      res.status(200).json({ ok: true })
    }),
  )

  router.get(
    '/me',
    requireAuth,
    asyncHandler(async (req, res) => {
      const [{ data: adminProfile }, { data: userProfile, error: profileError }] =
        await Promise.all([
          req.supabase
            .from('admin_profiles')
            .select(ADMIN_PROFILE_COLUMNS)
            .eq('id', req.user.id)
            .maybeSingle(),
          req.supabase
            .from('user_profiles')
            .select(USER_PROFILE_COLUMNS)
            .eq('id', req.user.id)
            .maybeSingle(),
        ])

      if (profileError) {
        throw mapSupabaseError(profileError, 'Could not load profile.')
      }

      const isAdmin = Boolean(adminProfile && adminProfile.is_active)
      res.status(200).json({
        user: {
          id: req.user.id,
          email: req.user.email,
          emailConfirmed: Boolean(req.user.email_confirmed_at),
        },
        accountType: isAdmin ? adminProfile.role : 'user',
        profile: isAdmin ? adminProfile : userProfile ?? null,
      })
    }),
  )

  router.patch(
    '/me',
    requireAuth,
    validateBody(authSchemas.updateProfile),
    asyncHandler(async (req, res) => {
      const { fullName, phone } = req.validatedBody
      const updated = unwrapSupabase(
        await req.supabase
          .from('user_profiles')
          .update({ full_name: fullName, phone })
          .eq('id', req.user.id)
          .select(USER_PROFILE_COLUMNS)
          .single(),
        'Could not update user profile.',
      )
      res.status(200).json({ profile: updated })
    }),
  )

  return router
}
