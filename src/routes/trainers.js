import { Router } from 'express'
import { nextDisplayOrder } from '../utils/db.js'
import { AppError, asyncHandler, unwrapSupabase } from '../utils/errors.js'
import {
  trainerSchemas,
  uuidParamSchema,
  validateBody,
  validateParams,
} from '../utils/validation.js'

const COLUMNS =
  'id, name, title, description, image_url, image_path, image_alt, display_order, is_active, created_at'

export function createTrainersRouter({ getAnonClient, requireAuth, requireAdmin }) {
  const router = Router()

  router.get(
    '/public',
    asyncHandler(async (_req, res) => {
      const anonClient = getAnonClient()
      const rows = unwrapSupabase(
        await anonClient
          .from('trainers')
          .select(COLUMNS)
          .eq('is_active', true)
          .order('display_order', { ascending: true }),
        'Could not load trainers.',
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
        await req.supabase.from('trainers').select(COLUMNS).order('display_order', { ascending: true }),
        'Could not load trainers.',
      )
      res.status(200).json({ rows: rows ?? [] })
    }),
  )

  router.post(
    '/',
    requireAuth,
    requireAdmin,
    validateBody(trainerSchemas.upsert),
    asyncHandler(async (req, res) => {
      const values = req.validatedBody
      const payload = {
        name: values.name,
        title: values.title,
        description: values.description,
        image_url: values.image_url || null,
        image_path: values.image_path || null,
        image_alt: values.image_alt || null,
        is_active: values.is_active,
        display_order: await nextDisplayOrder(req.supabase, 'trainers'),
      }
      const created = unwrapSupabase(
        await req.supabase.from('trainers').insert(payload).select(COLUMNS).single(),
        'Could not add trainer.',
      )
      res.status(201).json(created)
    }),
  )

  router.patch(
    '/:id',
    requireAuth,
    requireAdmin,
    validateParams(uuidParamSchema),
    validateBody(trainerSchemas.upsert),
    asyncHandler(async (req, res) => {
      const { id } = req.validatedParams
      const values = req.validatedBody
      const payload = {
        name: values.name,
        title: values.title,
        description: values.description,
        image_alt: values.image_alt || null,
        is_active: values.is_active,
      }
      if (values.image_url !== undefined) payload.image_url = values.image_url || null
      if (values.image_path !== undefined) payload.image_path = values.image_path || null

      const updated = unwrapSupabase(
        await req.supabase.from('trainers').update(payload).eq('id', id).select(COLUMNS).single(),
        'Could not save trainer.',
      )
      res.status(200).json(updated)
    }),
  )

  router.patch(
    '/:id/active',
    requireAuth,
    requireAdmin,
    validateParams(uuidParamSchema),
    validateBody(trainerSchemas.active),
    asyncHandler(async (req, res) => {
      const { id } = req.validatedParams
      const { is_active } = req.validatedBody
      const updated = unwrapSupabase(
        await req.supabase
          .from('trainers')
          .update({ is_active })
          .eq('id', id)
          .select('id, is_active')
          .single(),
        'Could not update trainer status.',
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
        await req.supabase.from('trainers').delete().eq('id', id).select('id'),
        'Could not delete trainer.',
      )
      if (!rows?.length) {
        throw new AppError(404, 'Trainer not found.', 'NOT_FOUND')
      }
      res.status(200).json({ ok: true, id })
    }),
  )

  return router
}
