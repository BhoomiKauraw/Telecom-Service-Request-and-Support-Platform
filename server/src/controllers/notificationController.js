import {
  getUnreadNotificationCount,
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from '../services/notificationService.js'
import { createHttpError } from '../utils/auth.js'
import {
  notificationIdParamsSchema,
  notificationListQuerySchema,
} from '../validators/notificationValidator.js'

function parse(schema, value) {
  const result = schema.safeParse(value)
  if (!result.success) {
    const error = createHttpError(400, 'Request validation failed')
    error.validationErrors = result.error.issues.map(({ path, message }) => ({ path, message }))
    throw error
  }
  return result.data
}

export async function listNotificationsController(request, response) {
  const filters = parse(notificationListQuerySchema, request.query)
  const result = await listNotifications(request.user.id, filters)
  return response.json({ status: 'success', ...result })
}

export async function unreadNotificationCountController(request, response) {
  const count = await getUnreadNotificationCount(request.user.id)
  return response.json({ status: 'success', count })
}

export async function markNotificationReadController(request, response) {
  const { id } = parse(notificationIdParamsSchema, request.params)
  const notification = await markNotificationRead(request.user.id, id)
  return response.json({ status: 'success', notification })
}

export async function markAllNotificationsReadController(request, response) {
  const result = await markAllNotificationsRead(request.user.id)
  return response.json({ status: 'success', ...result })
}
