import { randomUUID } from 'node:crypto'
import { prisma } from '../config/prisma.js'
import { emitToUser } from '../realtime/socketServer.js'
import { createHttpError } from '../utils/auth.js'

const notificationFields = {
  id: true,
  ticketId: true,
  type: true,
  title: true,
  message: true,
  isRead: true,
  readAt: true,
  createdAt: true,
}

export function createNotification(transaction, notification) {
  return transaction.notification.create({
    data: notification,
    select: { ...notificationFields, userId: true },
  })
}

export function publishNotifications(notifications) {
  for (const notification of notifications) {
    const { userId, ...payload } = notification
    emitToUser(userId, 'notification:new', payload)
  }
}

export function publishTicketUpdate(userIds, ticketId, updateType) {
  const payload = {
    eventId: randomUUID(),
    ticketId,
    updateType,
  }
  for (const userId of new Set(userIds.filter(Boolean))) {
    emitToUser(userId, 'ticket:update', payload)
  }
}

export async function listNotifications(userId, filters) {
  const where = {
    userId,
    ...(filters.unread === undefined ? {} : { isRead: filters.unread ? false : true }),
  }
  const skip = (filters.page - 1) * filters.pageSize
  const [total, notifications, unreadCount] = await prisma.$transaction([
    prisma.notification.count({ where }),
    prisma.notification.findMany({
      where,
      skip,
      take: filters.pageSize,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      select: notificationFields,
    }),
    prisma.notification.count({ where: { userId, isRead: false } }),
  ])
  return {
    notifications,
    unreadCount,
    pagination: {
      page: filters.page,
      pageSize: filters.pageSize,
      total,
      totalPages: Math.ceil(total / filters.pageSize),
    },
  }
}

export function getUnreadNotificationCount(userId) {
  return prisma.notification.count({ where: { userId, isRead: false } })
}

export async function markNotificationRead(userId, notificationId) {
  const notification = await prisma.$transaction(async (transaction) => {
    const current = await transaction.notification.findFirst({
      where: { id: notificationId, userId },
      select: { id: true, isRead: true, readAt: true },
    })
    if (!current) throw createHttpError(404, 'Notification not found')

    if (!current.isRead || !current.readAt) {
      await transaction.notification.updateMany({
        where: { id: notificationId, userId },
        data: { isRead: true, readAt: current.readAt || new Date() },
      })
    }

    return transaction.notification.findFirst({
      where: { id: notificationId, userId },
      select: notificationFields,
    })
  })
  const unreadCount = await getUnreadNotificationCount(userId)
  emitToUser(userId, 'notification:read', {
    id: notification.id,
    readAt: notification.readAt,
    unreadCount,
  })
  return notification
}

export async function markAllNotificationsRead(userId) {
  const readAt = new Date()
  const result = await prisma.notification.updateMany({
    where: { userId, isRead: false },
    data: { isRead: true, readAt },
  })
  emitToUser(userId, 'notification:read-all', { readAt, unreadCount: 0 })
  return { updated: result.count, readAt }
}
