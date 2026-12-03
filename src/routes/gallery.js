import { Router } from 'express'
import { nextDisplayOrder } from '../utils/db.js'
import { AppError, asyncHandler, unwrapSupabase } from '../utils/errors.js'
import {
  gallerySchemas,
  uuidParamSchema,
  validateBody,
  validateParams,
} from '../utils/validation.js'

const COLUMNS =
  'id, title, description, image_url, image_path, category_id, display_order, is_active, created_at, category:gallery_categories(id, name)'
const CATEGORY_COLUMNS = 'id, name, display_order'

export function createGalleryRouter({ getAnonClient, requireAuth, requireAdmin }) {
  const router = Router()

  router.get(
    '/public',
    asyncHandler(async (_req, res) => {
      const anonClient = getAnonClient()
      const rows = unwrapSupabase(
        await anonClient
          .from('gallery')
          .select(COLUMNS)
          .eq('is_active', true)
          .order('display_order', { ascending: true }),
        'Could not load gallery.',
      )
      res.status(200).json({ rows: rows ?? [] })
    }),
  )

  router.get(
    '/categories',
    asyncHandler(async (_req, res) => {
      const anonClient = getAnonClient()
      const rows = unwrapSupabase(
        await anonClient
          .from('gallery_categories')
          .select(CATEGORY_COLUMNS)
          .order('display_order', { ascending: true })
          .order('name', { ascending: true }),
        'Could not load gallery categories.',
      )
      res.status(200).json({ rows: rows ?? [] })
    }),
  )

  router.post(
    '/categories',
    requireAuth,
    requireAdmin,
    validateBody(gallerySchemas.category),
    asyncHandler(async (req, res) => {
      const { name } = req.validatedBody
      const created = unwrapSupabase(
        await req.supabase
          .from('gallery_categories')
          .insert({
            name,
            display_order: await nextDisplayOrder(req.supabase, 'gallery_categories'),
          })
          .select(CATEGORY_COLUMNS)
          .single(),
        'Could not add category.',
      )
      res.status(201).json(created)
    }),
  )

  router.patch(
    '/categories/:id',
    requireAuth,
    requireAdmin,
    validateParams(uuidParamSchema),
    validateBody(gallerySchemas.category),
    asyncHandler(async (req, res) => {
      const { id } = req.validatedParams
      const { name } = req.validatedBody
      const updated = unwrapSupabase(
        await req.supabase
          .from('gallery_categories')
          .update({ name })
          .eq('id', id)
          .select(CATEGORY_COLUMNS)
          .single(),
        'Could not rename category.',
      )
      res.status(200).json(updated)
    }),
  )

  router.delete(
    '/categories/:id',
    requireAuth,
    requireAdmin,
    validateParams(uuidParamSchema),
    asyncHandler(async (req, res) => {
      const { id } = req.validatedParams
      const rows = unwrapSupabase(
        await req.supabase.from('gallery_categories').delete().eq('id', id).select('id'),
        'Could not delete category.',
      )
      if (!rows?.length) {
        throw new AppError(404, 'Category not found.', 'NOT_FOUND')
      }
      res.status(200).json({ ok: true, id })
    }),
  )

  router.get(
    '/',
    requireAuth,
    requireAdmin,
    asyncHandler(async (req, res) => {
      const rows = unwrapSupabase(
        await req.supabase.from('gallery').select(COLUMNS).order('display_order', { ascending: true }),
        'Could not load gallery.',
      )
      res.status(200).json({ rows: rows ?? [] })
    }),
  )

  router.post(
    '/',
    requireAuth,
    requireAdmin,
    validateBody(gallerySchemas.create),
    asyncHandler(async (req, res) => {
      const values = req.validatedBody
      const payload = {
        title: values.title,
        description: values.description || null,
        image_url: values.image_url,
        image_path: values.image_path || null,
        category_id: values.category_id || null,
        is_active: values.is_active,
        display_order: await nextDisplayOrder(req.supabase, 'gallery'),
      }
      const created = unwrapSupabase(
        await req.supabase.from('gallery').insert(payload).select(COLUMNS).single(),
        'Could not add gallery item.',
      )
      res.status(201).json(created)
    }),
  )

  router.patch(
    '/:id',
    requireAuth,
    requireAdmin,
    validateParams(uuidParamSchema),
    validateBody(gallerySchemas.update),
    asyncHandler(async (req, res) => {
      const { id } = req.validatedParams
      const values = req.validatedBody
      const payload = {
        title: values.title,
        description: values.description || null,
        category_id: values.category_id || null,
        is_active: values.is_active,
      }
      if (values.image_url !== undefined) payload.image_url = values.image_url
      if (values.image_path !== undefined) payload.image_path = values.image_path || null

      const updated = unwrapSupabase(
        await req.supabase.from('gallery').update(payload).eq('id', id).select(COLUMNS).single(),
        'Could not save gallery item.',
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
        await req.supabase.from('gallery').delete().eq('id', id).select('id'),
        'Could not delete gallery item.',
      )
      if (!rows?.length) {
        throw new AppError(404, 'Gallery item not found.', 'NOT_FOUND')
      }
      res.status(200).json({ ok: true, id })
    }),
  )

  return router
}
