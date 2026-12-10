import { z } from 'zod'

const uuid = z.string().uuid()

export const createTicketSchema = z
  .object({
    subject: z.string().trim().min(1).max(200),
    description: z.string().trim().min(1).max(10000),
    categoryId: uuid,
    priority: z.enum(['LOW', 'MEDIUM', 'HIGH', 'URGENT']).default('MEDIUM'),
  })
  .strict()

export const ticketIdSchema = z.object({ id: uuid })

export const ticketListQuerySchema = z
  .object({
    status: z.enum(['OPEN', 'ASSIGNED', 'IN_PROGRESS', 'RESOLVED', 'CLOSED']).optional(),
    priority: z.enum(['LOW', 'MEDIUM', 'HIGH', 'URGENT']).optional(),
    categoryId: uuid.optional(),
    assignedAgentId: uuid.optional(),
    search: z.string().trim().min(1).max(200).optional(),
    page: z.coerce.number().int().min(1).default(1),
    pageSize: z.coerce.number().int().min(1).max(100).default(20),
    sort: z.enum(['asc', 'desc']).default('desc'),
    sortBy: z.enum(['createdAt', 'priority']).default('createdAt'),
  })
  .strict()

export const assignmentSchema = z
  .object({ assignedAgentId: uuid })
  .strict()

export const ticketStatusSchema = z
  .object({
    status: z.enum(['OPEN', 'ASSIGNED', 'IN_PROGRESS', 'RESOLVED', 'CLOSED']),
    note: z.string().trim().max(2000).optional(),
  })
  .strict()

export const commentSchema = z
  .object({
    body: z.string().trim().min(1).max(5000),
    isInternal: z.boolean().default(false),
  })
  .strict()
