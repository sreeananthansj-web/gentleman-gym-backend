import { Router } from 'express'
import { AppError, asyncHandler, unwrapSupabase } from '../utils/errors.js'
import {
  memberSchemas,
  sanitizeSearch,
  uuidParamSchema,
  validateBody,
  validateParams,
  validateQuery,
} from '../utils/validation.js'

const COLUMNS =
  'id, full_name, phone, email, joined_on, membership_status, current_plan_id, membership_start, membership_end, notes, created_at, plan:membership_plans(id, name)'

function todayIsoDate() {
  return new Date().toISOString().slice(0, 10)
}

export function createMembersRouter({ requireAuth, requireAdmin }) {
  const router = Router()

  router.use(requireAuth, requireAdmin)

  router.get(
    '/',
    validateQuery(memberSchemas.listQuery),
    asyncHandler(async (req, res) => {
      const { page, pageSize, search, status } = req.validatedQuery
      const today = todayIsoDate()
      let query = req.supabase.from('members').select(COLUMNS, { count: 'exact' })

      if (status === 'active') {
        query = query
          .eq('membership_status', 'active')
          .or(`membership_end.is.null,membership_end.gte.${today}`)
      } else if (status === 'expired') {
        query = query.or(
          `membership_status.eq.expired,and(membership_status.eq.active,membership_end.lt.${today})`,
        )
      } else if (status) {
        query = query.eq('membership_status', status)
      }

      const term = sanitizeSearch(search)
      if (term) {
        const clauses = [`full_name.ilike.%${term}%`, `email.ilike.%${term}%`]
        const digits = term.replace(/\D/g, '')
        if (digits.length >= 3) clauses.push(`phone.ilike.%${digits}%`)
        query = query.or(clauses.join(','))
      }

      const from = (page - 1) * pageSize
      const response = await query
        .order('created_at', { ascending: false })
        .order('id', { ascending: true })
        .range(from, from + pageSize - 1)

      const data = unwrapSupabase(response, 'Could not load members.')
      res.status(200).json({ rows: data ?? [], count: response.count ?? 0, page, pageSize })
    }),
  )

  router.post(
    '/',
    validateBody(memberSchemas.upsert),
    asyncHandler(async (req, res) => {
      const values = req.validatedBody
      const payload = {
        full_name: values.full_name,
        phone: values.phone,
        email: values.email || null,
        joined_on: values.joined_on || todayIsoDate(),
        membership_status: values.membership_status,
        notes: values.notes || null,
      }
      const created = unwrapSupabase(
        await req.supabase.from('members').insert(payload).select(COLUMNS).single(),
        'Could not add the member.',
      )
      res.status(201).json(created)
    }),
  )

  router.patch(
    '/:id',
    validateParams(uuidParamSchema),
    validateBody(memberSchemas.upsert),
    asyncHandler(async (req, res) => {
      const { id } = req.validatedParams
      const values = req.validatedBody
      const payload = {
        full_name: values.full_name,
        phone: values.phone,
        email: values.email || null,
        joined_on: values.joined_on || todayIsoDate(),
        membership_status: values.membership_status,
        notes: values.notes || null,
      }
      const updated = unwrapSupabase(
        await req.supabase.from('members').update(payload).eq('id', id).select(COLUMNS).single(),
        'Could not save the member.',
      )
      res.status(200).json(updated)
    }),
  )

  router.patch(
    '/:id/status',
    validateParams(uuidParamSchema),
    validateBody(memberSchemas.updateStatus),
    asyncHandler(async (req, res) => {
      const { id } = req.validatedParams
      const { status } = req.validatedBody
      const updated = unwrapSupabase(
        await req.supabase
          .from('members')
          .update({ membership_status: status })
          .eq('id', id)
          .select('id, membership_status')
          .single(),
        'Could not update membership status.',
      )
      res.status(200).json(updated)
    }),
  )

  router.delete(
    '/:id',
    validateParams(uuidParamSchema),
    asyncHandler(async (req, res) => {
      const { id } = req.validatedParams
      const rows = unwrapSupabase(
        await req.supabase.from('members').delete().eq('id', id).select('id'),
        'Could not delete the member.',
      )
      if (!rows?.length) {
        throw new AppError(404, 'Member not found.', 'NOT_FOUND')
      }
      res.status(200).json({ ok: true, id })
    }),
  )

  router.get(
    '/:id/history',
    validateParams(uuidParamSchema),
    asyncHandler(async (req, res) => {
      const { id } = req.validatedParams
      const rows = unwrapSupabase(
        await req.supabase
          .from('member_memberships')
          .select('id, plan_id, plan_name, start_date, end_date, status, notes, created_at')
          .eq('member_id', id)
          .order('start_date', { ascending: false }),
        'Could not load membership history.',
      )
      res.status(200).json({ rows: rows ?? [] })
    }),
  )

  router.post(
    '/:id/memberships',
    validateParams(uuidParamSchema),
    validateBody(memberSchemas.addMembership),
    asyncHandler(async (req, res) => {
      const { id } = req.validatedParams
      const { planId, planName, startDate, endDate, notes } = req.validatedBody

      const membershipId = unwrapSupabase(
        await req.supabase.rpc('add_member_membership', {
          p_member_id: id,
          p_plan_id: planId || null,
          p_plan_name: planName || null,
          p_start: startDate,
          p_end: endDate,
          p_notes: notes || null,
        }),
        'Could not add the membership period.',
      )

      res.status(201).json({ id: membershipId })
    }),
  )

  return router
}
