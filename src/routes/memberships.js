import { Router } from 'express'
import { nextDisplayOrder } from '../utils/db.js'
import { AppError, asyncHandler, unwrapSupabase } from '../utils/errors.js'
import {
  membershipPlanSchemas,
  uuidParamSchema,
  validateBody,
  validateParams,
} from '../utils/validation.js'

const COLUMNS =
  'id, name, description, price, currency, duration_value, duration_unit, features, is_featured, is_active, display_order, created_at'

export function createMembershipsRouter({ getAnonClient, requireAuth, requireAdmin }) {
  const router = Router()

  router.get(
    '/public',
    asyncHandler(async (_req, res) => {
      const anonClient = getAnonClient()
      const rows = unwrapSupabase(
        await anonClient
          .from('membership_plans')
          .select(COLUMNS)
          .eq('is_active', true)
          .order('display_order', { ascending: true }),
        'Could not load membership plans.',
      )
      res.status(200).json({ rows: rows ?? [] })
    }),
  )

  router.get(
    '/',
    requireAuth,
    requireAdmin,
    asyncHandler(async (req, res) => {
      const rows = unwrapSupabase(
        await req.supabase
          .from('membership_plans')
          .select(COLUMNS)
          .order('display_order', { ascending: true }),
        'Could not load membership plans.',
      )
      res.status(200).json({ rows: rows ?? [] })
    }),
  )

  router.post(
    '/',
    requireAuth,
    requireAdmin,
    validateBody(membershipPlanSchemas.upsert),
    asyncHandler(async (req, res) => {
      const values = req.validatedBody
      const payload = {
        ...values,
        price: values.price ?? null,
        display_order: await nextDisplayOrder(req.supabase, 'membership_plans'),
      }
      const created = unwrapSupabase(
        await req.supabase.from('membership_plans').insert(payload).select(COLUMNS).single(),
        'Could not add membership plan.',
      )
      res.status(201).json(created)
    }),
  )

  router.patch(
    '/:id',
    requireAuth,
    requireAdmin,
    validateParams(uuidParamSchema),
    validateBody(membershipPlanSchemas.upsert),
    asyncHandler(async (req, res) => {
      const { id } = req.validatedParams
      const values = req.validatedBody
      const payload = { ...values, price: values.price ?? null }
      const updated = unwrapSupabase(
        await req.supabase
          .from('membership_plans')
          .update(payload)
          .eq('id', id)
          .select(COLUMNS)
          .single(),
        'Could not save membership plan.',
      )
      res.status(200).json(updated)
    }),
  )

  router.patch(
    '/:id/active',
    requireAuth,
    requireAdmin,
    validateParams(uuidParamSchema),
    validateBody(membershipPlanSchemas.active),
    asyncHandler(async (req, res) => {
      const { id } = req.validatedParams
      const { is_active } = req.validatedBody
      const updated = unwrapSupabase(
        await req.supabase
          .from('membership_plans')
          .update({ is_active })
          .eq('id', id)
          .select('id, is_active')
          .single(),
        'Could not update membership plan status.',
      )
      res.status(200).json(updated)
    }),
  )

  router.delete(
    '/:id',
    requireAuth,
    requireAdmin,
    validateParams(uuidParamSchema),
    asyncHandler(async (req, res) => {
      const { id } = req.validatedParams
      const rows = unwrapSupabase(
        await req.supabase.from('membership_plans').delete().eq('id', id).select('id'),
        'Could not delete membership plan.',
      )
      if (!rows?.length) {
        throw new AppError(404, 'Membership plan not found.', 'NOT_FOUND')
      }
      res.status(200).json({ ok: true, id })
    }),
  )

  return router
}
