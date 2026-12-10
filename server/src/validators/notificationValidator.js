import { z } from 'zod'

export const notificationListQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    pageSize: z.coerce.number().int().min(1).max(100).default(20),
    unread: z.enum(['true', 'false']).transform((value) => value === 'true').optional(),
  })
  .strict()

export const notificationIdParamsSchema = z
  .object({ id: z.string().uuid() })
  .strict()
