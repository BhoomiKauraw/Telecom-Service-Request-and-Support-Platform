import { z } from 'zod'

const uuid = z.string().uuid()

const pageFields = {
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
}

export const adminUsersQuerySchema = z
  .object({
    ...pageFields,
    search: z.string().trim().min(1).max(200).optional(),
    role: z.enum(['CUSTOMER', 'AGENT', 'ADMIN']).optional(),
    isActive: z.enum(['true', 'false']).transform((value) => value === 'true').optional(),
  })
  .strict()

export const adminAgentsQuerySchema = z
  .object({
    ...pageFields,
    search: z.string().trim().min(1).max(200).optional(),
    isActive: z.enum(['true', 'false']).transform((value) => value === 'true').optional(),
  })
  .strict()

export const adminAgentDetailQuerySchema = z
  .object({
    ...pageFields,
    status: z.enum(['OPEN', 'ASSIGNED', 'IN_PROGRESS', 'RESOLVED', 'CLOSED']).optional(),
  })
  .strict()

export const adminCategoryQuerySchema = z
  .object({
    ...pageFields,
    search: z.string().trim().min(1).max(200).optional(),
    isActive: z.enum(['true', 'false']).transform((value) => value === 'true').optional(),
  })
  .strict()

export const adminIdParamsSchema = z.object({ id: uuid }).strict()

export const userStatusSchema = z.object({ isActive: z.boolean() }).strict()

const agentPasswordSchema = z
  .string()
  .min(12, 'Agent password must be at least 12 characters long')
  .refine((password) => Buffer.byteLength(password, 'utf8') <= 72, {
    message: 'Password must be no more than 72 bytes',
  })

export const createAgentSchema = z
  .object({
    fullName: z.string().trim().min(1).max(120),
    email: z.string().trim().toLowerCase().email().max(320),
    password: agentPasswordSchema,
    phone: z.string().trim().max(32).optional(),
  })
  .strict()

export const categoryCreateSchema = z
  .object({
    name: z.string().trim().min(1).max(100),
    description: z.string().trim().min(1).max(1000),
  })
  .strict()

export const categoryUpdateSchema = z
  .object({
    name: z.string().trim().min(1).max(100).optional(),
    description: z.string().trim().min(1).max(1000).optional(),
    isActive: z.boolean().optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, {
    message: 'At least one category field must be provided',
  })

export const slaPriorityParamsSchema = z
  .object({ priority: z.enum(['LOW', 'MEDIUM', 'HIGH', 'URGENT']) })
  .strict()

export const slaPolicyUpdateSchema = z
  .object({
    firstResponseMinutes: z.number().int().min(1).max(525600),
    resolutionMinutes: z.number().int().min(1).max(525600),
  })
  .strict()
  .refine((value) => value.resolutionMinutes >= value.firstResponseMinutes, {
    message: 'Resolution target must be at least the first response target',
    path: ['resolutionMinutes'],
  })

const dateInputSchema = z.string().refine((value) => {
  const dateOnly = /^\d{4}-\d{2}-\d{2}$/.test(value)
  const dateTimeWithZone =
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,9})?)?(?:Z|[+-]\d{2}:\d{2})$/i.test(value)
  if (!dateOnly && !dateTimeWithZone) return false
  const parsed = new Date(dateOnly ? `${value}T00:00:00.000Z` : value)
  return (
    !Number.isNaN(parsed.getTime()) &&
    (!dateOnly || parsed.toISOString().slice(0, 10) === value)
  )
}, 'Use an ISO date or a timezone-qualified ISO timestamp')

export const adminDateRangeQuerySchema = z
  .object({
    from: dateInputSchema.optional(),
    to: dateInputSchema.optional(),
  })
  .strict()

export const adminAnalyticsQuerySchema = adminDateRangeQuerySchema
