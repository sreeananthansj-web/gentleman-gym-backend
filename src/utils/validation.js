import { z } from 'zod'
import { AppError } from './errors.js'

export function sanitizeSearch(value) {
  return String(value ?? '')
    .replace(/[,()"'\\%_*:]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 60)
}

export function normaliseIndianPhone(value) {
  const digits = String(value ?? '').replace(/\D/g, '')
  const local =
    digits.length === 12 && digits.startsWith('91')
      ? digits.slice(2)
      : digits.length === 11 && digits.startsWith('0')
        ? digits.slice(1)
        : digits
  return /^[6-9]\d{9}$/.test(local) ? local : null
}

export function normaliseFlexiblePhone(value) {
  const indian = normaliseIndianPhone(value)
  if (indian) return indian
  const cleaned = String(value ?? '').trim().replace(/[\s\-().]/g, '')
  return /^\+?[0-9]{7,15}$/.test(cleaned) ? cleaned : null
}

export const uuidParamSchema = z.object({
  id: z.string().uuid('Invalid resource ID format.'),
})

export const paginationQuerySchema = z.object({
  page: z.coerce.number().int().min(1).max(1000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(10),
  search: z.string().max(100).optional().default(''),
})

export const dateStringSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be in YYYY-MM-DD format.')

const flexiblePhoneSchema = z
  .string()
  .trim()
  .transform((val, ctx) => {
    const normalized = normaliseFlexiblePhone(val)
    if (!normalized) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Enter a valid 7–15 digit phone number.',
      })
      return z.NEVER
    }
    return normalized
  })

const indianPhoneSchema = z
  .string()
  .trim()
  .transform((val, ctx) => {
    const normalized = normaliseIndianPhone(val)
    if (!normalized) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Enter a valid 10-digit Indian mobile number.',
      })
      return z.NEVER
    }
    return normalized
  })

export const authSchemas = {
  register: z.object({
    fullName: z.string().trim().min(2).max(80),
    email: z.string().trim().email().max(254),
    phone: flexiblePhoneSchema,
    password: z.string().min(8).max(128),
  }),
  login: z.object({
    email: z.string().trim().email().max(254),
    password: z.string().min(1).max(128),
  }),
  refresh: z.object({
    refreshToken: z.string().min(10),
  }),
  forgotPassword: z.object({
    email: z.string().trim().email().max(254),
  }),
  resetPassword: z.object({
    password: z.string().min(8).max(128),
  }),
  updateProfile: z.object({
    fullName: z.string().trim().min(2).max(80),
    phone: flexiblePhoneSchema,
  }),
}

export const enquirySchemas = {
  create: z.object({
    name: z.string().trim().min(2).max(80),
    phone: indianPhoneSchema,
    goal: z.string().trim().min(2).max(80),
    message: z.string().trim().max(600).optional().default(''),
    website: z.string().max(200).optional().default(''),
  }),
  listQuery: paginationQuerySchema.extend({
    status: z
      .enum(['', 'new', 'contacted', 'interested', 'converted', 'not_interested'])
      .optional()
      .default(''),
    goal: z.string().max(80).optional().default(''),
    sort: z.enum(['newest', 'oldest']).optional().default('newest'),
  }),
  update: z
    .object({
      status: z.enum(['new', 'contacted', 'interested', 'converted', 'not_interested']).optional(),
      admin_notes: z.string().max(4000).nullable().optional(),
    })
    .refine((data) => data.status !== undefined || data.admin_notes !== undefined, {
      message: 'Provide status or admin_notes to update.',
    }),
}

export const memberSchemas = {
  listQuery: paginationQuerySchema.extend({
    status: z
      .enum(['', 'none', 'active', 'expired', 'frozen', 'cancelled'])
      .optional()
      .default(''),
  }),
  upsert: z.object({
    full_name: z.string().trim().min(2).max(80),
    phone: flexiblePhoneSchema,
    email: z.string().trim().email().max(254).nullable().optional(),
    joined_on: dateStringSchema.optional(),
    membership_status: z
      .enum(['none', 'active', 'expired', 'frozen', 'cancelled'])
      .default('none'),
    notes: z.string().trim().max(4000).nullable().optional(),
  }),
  updateStatus: z.object({
    status: z.enum(['none', 'active', 'expired', 'frozen', 'cancelled']),
  }),
  addMembership: z
    .object({
      planId: z.string().uuid().nullable().optional(),
      planName: z.string().trim().min(1).max(120).nullable().optional(),
      startDate: dateStringSchema,
      endDate: dateStringSchema,
      notes: z.string().trim().max(1000).nullable().optional(),
    })
    .refine((d) => Boolean(d.planId || d.planName), {
      message: 'Either planId or planName is required.',
    })
    .refine((d) => d.endDate >= d.startDate, {
      message: 'endDate must be on or after startDate.',
    }),
}

export const membershipPlanSchemas = {
  upsert: z.object({
    name: z.string().trim().min(1).max(80),
    description: z.string().trim().max(600).optional().default(''),
    price: z.number().nonnegative().nullable().optional(),
    currency: z
      .string()
      .regex(/^[A-Z]{3}$/)
      .optional()
      .default('INR'),
    duration_value: z.number().int().min(1).max(1000).default(1),
    duration_unit: z.enum(['day', 'week', 'month', 'year']).default('month'),
    features: z.array(z.string().trim().min(1).max(150)).max(20).optional().default([]),
    is_featured: z.boolean().optional().default(false),
    is_active: z.boolean().optional().default(true),
  }),
  active: z.object({
    is_active: z.boolean(),
  }),
}

export const trainerSchemas = {
  upsert: z.object({
    name: z.string().trim().min(1).max(80),
    title: z.string().trim().min(1).max(120),
    description: z.string().trim().max(1000).optional().default(''),
    image_url: z.string().trim().max(1000).nullable().optional(),
    image_path: z.string().trim().max(500).nullable().optional(),
    image_alt: z.string().trim().max(200).nullable().optional(),
    is_active: z.boolean().optional().default(true),
  }),
  active: z.object({
    is_active: z.boolean(),
  }),
}

export const gallerySchemas = {
  create: z.object({
    title: z.string().trim().min(1).max(120),
    description: z.string().trim().max(300).nullable().optional(),
    image_url: z.string().trim().min(1).max(1000),
    image_path: z.string().trim().max(500).nullable().optional(),
    category_id: z.string().uuid().nullable().optional(),
    is_active: z.boolean().optional().default(true),
  }),
  update: z.object({
    title: z.string().trim().min(1).max(120),
    description: z.string().trim().max(300).nullable().optional(),
    image_url: z.string().trim().min(1).max(1000).optional(),
    image_path: z.string().trim().max(500).nullable().optional(),
    category_id: z.string().uuid().nullable().optional(),
    is_active: z.boolean().optional().default(true),
  }),
  category: z.object({
    name: z.string().trim().min(1).max(60),
  }),
}

export const faqSchemas = {
  upsert: z.object({
    question: z.string().trim().min(3).max(300),
    answer: z.string().trim().min(1).max(2000),
    is_active: z.boolean().optional().default(true),
  }),
  active: z.object({
    is_active: z.boolean(),
  }),
}

function formatZodIssues(error) {
  return error.issues.map((issue) => ({
    field: issue.path.join('.') || 'root',
    message: issue.message,
  }))
}

export function validateBody(schema) {
  return (req, _res, next) => {
    const parsed = schema.safeParse(req.body ?? {})
    if (!parsed.success) {
      return next(
        new AppError(400, 'Request body validation failed.', 'VALIDATION_ERROR', formatZodIssues(parsed.error)),
      )
    }
    req.validatedBody = parsed.data
    return next()
  }
}

export function validateQuery(schema) {
  return (req, _res, next) => {
    const parsed = schema.safeParse(req.query ?? {})
    if (!parsed.success) {
      return next(
        new AppError(400, 'Query parameter validation failed.', 'VALIDATION_ERROR', formatZodIssues(parsed.error)),
      )
    }
    req.validatedQuery = parsed.data
    return next()
  }
}

export function validateParams(schema) {
  return (req, _res, next) => {
    const parsed = schema.safeParse(req.params ?? {})
    if (!parsed.success) {
      return next(
        new AppError(400, 'URL parameter validation failed.', 'VALIDATION_ERROR', formatZodIssues(parsed.error)),
      )
    }
    req.validatedParams = parsed.data
    return next()
  }
}
