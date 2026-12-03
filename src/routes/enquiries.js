import { Router } from 'express'
import { AppError, asyncHandler, unwrapSupabase } from '../utils/errors.js'
import {
  enquirySchemas,
  sanitizeSearch,
  uuidParamSchema,
  validateBody,
  validateParams,
  validateQuery,
} from '../utils/validation.js'

const COLUMNS =
  'id, full_name, phone, fitness_goal, message, status, admin_notes, source, created_at, updated_at'

const RPC_ERROR_MAP = {
  invalid_name: [400, 'Please enter a valid name (2–80 characters).'],
  invalid_phone: [400, 'Enter a valid 10-digit Indian mobile number.'],
  invalid_goal: [400, 'Please choose a fitness goal.'],
  invalid_message: [400, 'Please keep your message under 600 characters.'],
  rate_limited: [429, 'Too many enquiries received recently. Please call the gym or try again later.'],
}

export function createEnquiriesRouter({
  getAnonClient,
  requireAuth,
  requireAdmin,
  enquiryLimiter,
}) {
  const router = Router()

  router.post(
    '/',
    enquiryLimiter,
    validateBody(enquirySchemas.create),
    asyncHandler(async (req, res) => {
      const { name, phone, goal, message, website } = req.validatedBody
      const anonClient = getAnonClient()

      const data = unwrapSupabase(
        await anonClient.rpc('submit_enquiry', {
          p_full_name: name,
          p_phone: phone,
          p_fitness_goal: goal,
          p_message: message || null,
          p_website: website || null,
        }),
        'Could not submit enquiry.',
      )

      if (!data?.ok) {
        const [statusCode, msg] = RPC_ERROR_MAP[data?.error] || [400, 'Could not submit enquiry.']
        throw new AppError(statusCode, msg, data?.error?.toUpperCase() || 'ENQUIRY_REJECTED')
      }

      res.status(201).json({ ok: true })
    }),
  )

  router.get(
    '/',
    requireAuth,
    requireAdmin,
    validateQuery(enquirySchemas.listQuery),
    asyncHandler(async (req, res) => {
      const { page, pageSize, search, goal, status, sort } = req.validatedQuery
      let query = req.supabase.from('enquiries').select(COLUMNS, { count: 'exact' })

      if (status) query = query.eq('status', status)
      if (goal) query = query.eq('fitness_goal', goal)

      const term = sanitizeSearch(search)
      if (term) {
        const clauses = [`full_name.ilike.%${term}%`]
        const digits = term.replace(/\D/g, '')
        if (digits.length >= 3) clauses.push(`phone.ilike.%${digits}%`)
        query = query.or(clauses.join(','))
      }

      const from = (page - 1) * pageSize
      const response = await query
        .order('created_at', { ascending: sort === 'oldest' })
        .order('id', { ascending: true })
        .range(from, from + pageSize - 1)

      const data = unwrapSupabase(response, 'Could not load enquiries.')
      res.status(200).json({ rows: data ?? [], count: response.count ?? 0, page, pageSize })
    }),
  )

  router.get(
    '/stats',
    requireAuth,
    requireAdmin,
    asyncHandler(async (req, res) => {
      const stats = unwrapSupabase(
        await req.supabase.rpc('admin_enquiry_stats'),
        'Could not load enquiry statistics.',
      )
      res.status(200).json(stats)
    }),
  )

  router.patch(
    '/:id',
    requireAuth,
    requireAdmin,
    validateParams(uuidParamSchema),
    validateBody(enquirySchemas.update),
    asyncHandler(async (req, res) => {
      const { id } = req.validatedParams
      const { status, admin_notes } = req.validatedBody
      const patch = {}
      if (status !== undefined) patch.status = status
      if (admin_notes !== undefined) {
        patch.admin_notes = admin_notes?.trim() ? admin_notes.trim() : null
      }

      const updated = unwrapSupabase(
        await req.supabase.from('enquiries').update(patch).eq('id', id).select(COLUMNS).single(),
        'Could not update the enquiry.',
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
        await req.supabase.from('enquiries').delete().eq('id', id).select('id'),
        'Could not delete the enquiry.',
      )
      if (!rows?.length) {
        throw new AppError(404, 'Enquiry not found.', 'NOT_FOUND')
      }
      res.status(200).json({ ok: true, id })
    }),
  )

  return router
}
