import { Router } from 'express'
import { nextDisplayOrder } from '../utils/db.js'
import { AppError, asyncHandler, unwrapSupabase } from '../utils/errors.js'
import {
  faqSchemas,
  uuidParamSchema,
  validateBody,
  validateParams,
} from '../utils/validation.js'

const COLUMNS = 'id, question, answer, display_order, is_active, created_at'

export function createFaqsRouter({ getAnonClient, requireAuth, requireAdmin }) {
  const router = Router()

  router.get(
    '/public',
    asyncHandler(async (_req, res) => {
      const anonClient = getAnonClient()
      const rows = unwrapSupabase(
        await anonClient
          .from('faqs')
          .select(COLUMNS)
          .eq('is_active', true)
          .order('display_order', { ascending: true }),
        'Could not load FAQs.',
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
        await req.supabase.from('faqs').select(COLUMNS).order('display_order', { ascending: true }),
        'Could not load FAQs.',
      )
      res.status(200).json({ rows: rows ?? [] })
    }),
  )

  router.post(
    '/',
    requireAuth,
    requireAdmin,
    validateBody(faqSchemas.upsert),
    asyncHandler(async (req, res) => {
      const values = req.validatedBody
      const payload = {
        ...values,
        display_order: await nextDisplayOrder(req.supabase, 'faqs'),
      }
      const created = unwrapSupabase(
        await req.supabase.from('faqs').insert(payload).select(COLUMNS).single(),
        'Could not add FAQ.',
      )
      res.status(201).json(created)
    }),
  )

  router.patch(
    '/:id',
    requireAuth,
    requireAdmin,
    validateParams(uuidParamSchema),
    validateBody(faqSchemas.upsert),
    asyncHandler(async (req, res) => {
      const { id } = req.validatedParams
      const updated = unwrapSupabase(
        await req.supabase
          .from('faqs')
          .update(req.validatedBody)
          .eq('id', id)
          .select(COLUMNS)
          .single(),
        'Could not save FAQ.',
      )
      res.status(200).json(updated)
    }),
  )

  router.patch(
    '/:id/active',
    requireAuth,
    requireAdmin,
    validateParams(uuidParamSchema),
    validateBody(faqSchemas.active),
    asyncHandler(async (req, res) => {
      const { id } = req.validatedParams
      const { is_active } = req.validatedBody
      const updated = unwrapSupabase(
        await req.supabase
          .from('faqs')
          .update({ is_active })
          .eq('id', id)
          .select('id, is_active')
          .single(),
        'Could not update FAQ status.',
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
        await req.supabase.from('faqs').delete().eq('id', id).select('id'),
        'Could not delete FAQ.',
      )
      if (!rows?.length) {
        throw new AppError(404, 'FAQ not found.', 'NOT_FOUND')
      }
      res.status(200).json({ ok: true, id })
    }),
  )

  return router
}
