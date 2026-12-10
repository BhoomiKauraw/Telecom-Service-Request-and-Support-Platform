import { randomBytes } from 'node:crypto'
import { prisma } from '../config/prisma.js'
import {
  createNotification,
  publishNotifications,
  publishTicketUpdate,
} from './notificationService.js'
import { createHttpError } from '../utils/auth.js'

const userSummary = {
  id: true,
  fullName: true,
  email: true,
}

const ticketSummary = {
  id: true,
  ticketNumber: true,
  subject: true,
  description: true,
  status: true,
  priority: true,
  customerId: true,
  assignedAgentId: true,
  categoryId: true,
  resolutionNote: true,
  resolvedAt: true,
  closedAt: true,
  createdAt: true,
  updatedAt: true,
  customer: { select: userSummary },
  assignedAgent: {
    select: { id: true, fullName: true },
  },
  category: { select: { id: true, name: true, description: true } },
}

function isTicketNumberCollision(error) {
  return error?.code === 'P2002'
}

function isTransactionConflict(error) {
  return error?.code === 'P2034'
}

function throwTransactionConflict(error) {
  if (isTransactionConflict(error)) {
    throw createHttpError(409, 'The ticket was updated by another request. Reload and retry.')
  }
  throw error
}

function canAccessTicket(ticket, user) {
  if (user.role === 'ADMIN') return true
  if (user.role === 'CUSTOMER') return ticket.customerId === user.id
  if (user.role === 'AGENT') {
    return (
      ticket.assignedAgentId === user.id ||
      (ticket.status === 'OPEN' && ticket.assignedAgentId === null)
    )
  }
  return false
}

async function getActiveAdminIds(transaction) {
  const admins = await transaction.user.findMany({
    where: { role: 'ADMIN', isActive: true },
    select: { id: true },
  })
  return admins.map(({ id }) => id)
}

async function getActiveAgentIds(transaction) {
  const agents = await transaction.user.findMany({
    where: { role: 'AGENT', isActive: true },
    select: { id: true },
  })
  return agents.map(({ id }) => id)
}

async function getAccessibleTicket(ticketId, user, include = {}) {
  const ticket = await prisma.ticket.findUnique({
    where: { id: ticketId },
    ...include,
  })

  if (!ticket) throw createHttpError(404, 'Ticket not found')
  if (!canAccessTicket(ticket, user)) {
    throw createHttpError(403, 'You do not have permission to access this ticket')
  }
  return ticket
}

export async function createTicket(user, input) {
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const ticketNumber = `TSP-${new Date().getUTCFullYear()}-${randomBytes(6)
      .toString('hex')
      .toUpperCase()}`

    try {
      const committed = await prisma.$transaction(async (transaction) => {
        const category = await transaction.category.findFirst({
          where: { id: input.categoryId, isActive: true },
          select: { id: true },
        })
        if (!category) {
          throw createHttpError(400, 'Category does not exist or is inactive')
        }

        const slaPolicy = await transaction.slaPolicy.findUnique({
          where: { priority: input.priority },
          select: { firstResponseMinutes: true, resolutionMinutes: true },
        })
        if (!slaPolicy) {
          throw createHttpError(503, 'SLA policies are not configured')
        }

        const ticket = await transaction.ticket.create({
          data: {
            ticketNumber,
            subject: input.subject,
            description: input.description,
            priority: input.priority,
            customerId: user.id,
            categoryId: input.categoryId,
            status: 'OPEN',
          },
          select: ticketSummary,
        })

        await transaction.ticketHistory.create({
          data: {
            ticketId: ticket.id,
            actorId: user.id,
            action: 'TICKET_CREATED',
            newValue: 'OPEN',
          },
        })
        await transaction.ticketSla.create({
          data: {
            ticketId: ticket.id,
            priority: input.priority,
            firstResponseDueAt: new Date(
              ticket.createdAt.getTime() + slaPolicy.firstResponseMinutes * 60_000,
            ),
            resolutionDueAt: new Date(
              ticket.createdAt.getTime() + slaPolicy.resolutionMinutes * 60_000,
            ),
          },
        })
        const adminIds = await getActiveAdminIds(transaction)
        const agentIds = await getActiveAgentIds(transaction)
        const notifications = [
          await createNotification(transaction, {
            userId: user.id,
            ticketId: ticket.id,
            type: 'TICKET_CREATED',
            title: 'Request received',
            message: `Ticket ${ticket.ticketNumber} has been created.`,
          }),
        ]
        for (const adminId of adminIds) {
          notifications.push(
            await createNotification(transaction, {
              userId: adminId,
              ticketId: ticket.id,
              type: 'TICKET_CREATED',
              title: 'New support request',
              message: `Ticket ${ticket.ticketNumber} was submitted.`,
            }),
          )
        }
        return {
          ticket,
          notifications,
          recipientIds: [user.id, ...adminIds, ...agentIds],
        }
      })
      publishNotifications(committed.notifications)
      publishTicketUpdate(committed.recipientIds, committed.ticket.id, 'created')
      return committed.ticket
    } catch (error) {
      if (isTicketNumberCollision(error)) {
        if (attempt < 4) continue
        throw createHttpError(409, 'Could not allocate a unique ticket number. Please retry.')
      }
      throw error
    }
  }

  throw createHttpError(409, 'Could not allocate a unique ticket number. Please retry.')
}

export async function listTickets(user, filters) {
  if (filters.assignedAgentId && user.role !== 'ADMIN') {
    throw createHttpError(403, 'Only administrators can filter by assigned agent')
  }

  const scope =
    user.role === 'CUSTOMER'
      ? { customerId: user.id }
      : user.role === 'AGENT'
        ? {
            OR: [
              { assignedAgentId: user.id },
              { status: 'OPEN', assignedAgentId: null },
            ],
          }
        : user.role === 'ADMIN'
          ? {}
          : null
  if (scope === null) throw createHttpError(403, 'You do not have permission to list tickets')

  const where = {
    ...scope,
    ...(filters.status ? { status: filters.status } : {}),
    ...(filters.priority ? { priority: filters.priority } : {}),
    ...(filters.categoryId ? { categoryId: filters.categoryId } : {}),
    ...(filters.assignedAgentId ? { assignedAgentId: filters.assignedAgentId } : {}),
    ...(filters.search
      ? {
          AND: [
            {
              OR: [
                { ticketNumber: { contains: filters.search, mode: 'insensitive' } },
                { subject: { contains: filters.search, mode: 'insensitive' } },
              ],
            },
          ],
        }
      : {}),
  }
  const skip = (filters.page - 1) * filters.pageSize
  const [total, tickets] = await prisma.$transaction([
    prisma.ticket.count({ where }),
    prisma.ticket.findMany({
      where,
      skip,
      take: filters.pageSize,
      orderBy:
        filters.sortBy === 'priority'
          ? [{ priority: filters.sort }, { createdAt: 'desc' }]
          : { createdAt: filters.sort },
      select: ticketSummary,
    }),
  ])

  return {
    tickets,
    pagination: {
      page: filters.page,
      pageSize: filters.pageSize,
      total,
      totalPages: Math.ceil(total / filters.pageSize),
    },
  }
}

export async function getTicketDetails(ticketId, user) {
  const includeInternal = user.role !== 'CUSTOMER'
  return getAccessibleTicket(ticketId, user, {
    select: {
      ...ticketSummary,
      comments: {
        where: includeInternal ? {} : { isInternal: false },
        orderBy: { createdAt: 'asc' },
        select: {
          id: true,
          body: true,
          isInternal: true,
          createdAt: true,
          author: {
            select: { id: true, fullName: true, role: true },
          },
        },
      },
    },
  })
}

export async function assignTicket(ticketId, actor, assignedAgentId) {
  try {
    const committed = await prisma.$transaction(
      async (transaction) => {
        const current = await transaction.ticket.findUnique({
          where: { id: ticketId },
          select: {
            id: true,
            ticketNumber: true,
            customerId: true,
            status: true,
            assignedAgentId: true,
          },
        })
        if (!current) throw createHttpError(404, 'Ticket not found')
        if (current.status === 'CLOSED') {
          throw createHttpError(409, 'Closed tickets cannot be assigned')
        }

        const agent = await transaction.user.findFirst({
          where: { id: assignedAgentId, role: 'AGENT', isActive: true },
          select: { id: true, fullName: true },
        })
        if (!agent) throw createHttpError(400, 'Assigned user must be an active agent')

        if (current.assignedAgentId === assignedAgentId && current.status !== 'OPEN') {
          return {
            ticket: await transaction.ticket.findUnique({
              where: { id: ticketId },
              select: ticketSummary,
            }),
            notifications: [],
            recipientIds: [],
          }
        }

        const nextStatus = current.status === 'OPEN' ? 'ASSIGNED' : current.status
        const updated = await transaction.ticket.updateMany({
          where: {
            id: ticketId,
            status: current.status,
            assignedAgentId: current.assignedAgentId,
          },
          data: { assignedAgentId, status: nextStatus },
        })
        if (updated.count !== 1) {
          throw createHttpError(409, 'The ticket was updated by another request. Reload and retry.')
        }

        await transaction.ticketHistory.create({
          data: {
            ticketId,
            actorId: actor.id,
            action: 'ASSIGNED',
            oldValue: current.assignedAgentId,
            newValue: assignedAgentId,
          },
        })
        const notifications = [
          await createNotification(transaction, {
            userId: current.customerId,
            ticketId,
            type: 'TICKET_ASSIGNED',
            title: 'Support agent assigned',
            message: `Ticket ${current.ticketNumber} has been assigned to ${agent.fullName}.`,
          }),
          await createNotification(transaction, {
            userId: agent.id,
            ticketId,
            type: 'TICKET_ASSIGNED',
            title: current.assignedAgentId ? 'Ticket reassigned to you' : 'Ticket assigned to you',
            message: `Ticket ${current.ticketNumber} is now in your queue.`,
          }),
        ]
        const adminIds = await getActiveAdminIds(transaction)
        return {
          ticket: await transaction.ticket.findUnique({
            where: { id: ticketId },
            select: ticketSummary,
          }),
          notifications,
          recipientIds: [
            current.customerId,
            current.assignedAgentId,
            agent.id,
            ...adminIds,
          ],
        }
      },
      { isolationLevel: 'Serializable' },
    )
    publishNotifications(committed.notifications)
    if (committed.recipientIds.length) {
      publishTicketUpdate(committed.recipientIds, ticketId, 'assigned')
    }
    return committed.ticket
  } catch (error) {
    throwTransactionConflict(error)
  }
}

export async function claimTicket(ticketId, actor) {
  try {
    const committed = await prisma.$transaction(
      async (transaction) => {
        const current = await transaction.ticket.findUnique({
          where: { id: ticketId },
          select: {
            id: true,
            ticketNumber: true,
            customerId: true,
          },
        })
        if (!current) throw createHttpError(404, 'Ticket not found')

        const agent = await transaction.user.findFirst({
          where: { id: actor.id, role: 'AGENT', isActive: true },
          select: { id: true, fullName: true },
        })
        if (!agent) throw createHttpError(403, 'Only active agents can claim tickets')

        const updated = await transaction.ticket.updateMany({
          where: { id: ticketId, status: 'OPEN', assignedAgentId: null },
          data: { assignedAgentId: agent.id, status: 'ASSIGNED' },
        })
        if (updated.count !== 1) {
          throw createHttpError(409, 'This ticket is no longer available to claim.')
        }

        await transaction.ticketHistory.create({
          data: {
            ticketId,
            actorId: agent.id,
            action: 'ASSIGNED',
            oldValue: null,
            newValue: agent.id,
          },
        })
        const notifications = [
          await createNotification(transaction, {
            userId: current.customerId,
            ticketId,
            type: 'TICKET_ASSIGNED',
            title: 'Support agent assigned',
            message: `Ticket ${current.ticketNumber} has been assigned to ${agent.fullName}.`,
          }),
          await createNotification(transaction, {
            userId: agent.id,
            ticketId,
            type: 'TICKET_ASSIGNED',
            title: 'Ticket assigned to you',
            message: `Ticket ${current.ticketNumber} is now in your queue.`,
          }),
        ]
        const adminIds = await getActiveAdminIds(transaction)
        const agentIds = await getActiveAgentIds(transaction)
        const ticket = await transaction.ticket.findUnique({
          where: { id: ticketId },
          select: ticketSummary,
        })
        return {
          ticket,
          notifications,
          recipientIds: [current.customerId, ...adminIds, ...agentIds],
        }
      },
      { isolationLevel: 'Serializable' },
    )
    publishNotifications(committed.notifications)
    publishTicketUpdate(committed.recipientIds, ticketId, 'assigned')
    return committed.ticket
  } catch (error) {
    throwTransactionConflict(error)
  }
}

export async function changeTicketStatus(ticketId, actor, input) {
  try {
    const committed = await prisma.$transaction(
      async (transaction) => {
        const current = await transaction.ticket.findUnique({
          where: { id: ticketId },
          select: {
            id: true,
            ticketNumber: true,
            status: true,
            customerId: true,
            assignedAgentId: true,
          },
        })
        if (!current) throw createHttpError(404, 'Ticket not found')

        if (
          input.status === 'IN_PROGRESS' &&
          !(
            actor.role === 'ADMIN' ||
            (actor.role === 'AGENT' && current.assignedAgentId === actor.id)
          )
        ) {
          throw createHttpError(403, 'Only the assigned agent or an administrator can start work')
        }
        if (
          input.status === 'RESOLVED' &&
          !(
            actor.role === 'ADMIN' ||
            (actor.role === 'AGENT' && current.assignedAgentId === actor.id)
          )
        ) {
          throw createHttpError(403, 'Only the assigned agent or an administrator can resolve tickets')
        }
        if (
          input.status === 'CLOSED' &&
          !(actor.role === 'ADMIN' || (actor.role === 'CUSTOMER' && current.customerId === actor.id))
        ) {
          throw createHttpError(403, 'Only the owning customer or an administrator can close tickets')
        }

        const allowedTransition =
          (current.status === 'ASSIGNED' && input.status === 'IN_PROGRESS') ||
          (current.status === 'IN_PROGRESS' && input.status === 'RESOLVED') ||
          (current.status === 'RESOLVED' && input.status === 'CLOSED')
        if (!allowedTransition) {
          throw createHttpError(400, `Cannot change ticket status from ${current.status} to ${input.status}`)
        }
        if (input.status === 'RESOLVED' && !input.note?.trim()) {
          throw createHttpError(400, 'A resolution note is required')
        }

        const timestamp = new Date()
        const data = {
          status: input.status,
          ...(input.status === 'RESOLVED'
            ? { resolutionNote: input.note.trim(), resolvedAt: timestamp }
            : {}),
          ...(input.status === 'CLOSED' ? { closedAt: timestamp } : {}),
        }
        const updated = await transaction.ticket.updateMany({
          where: {
            id: ticketId,
            status: current.status,
            assignedAgentId: current.assignedAgentId,
          },
          data,
        })
        if (updated.count !== 1) {
          throw createHttpError(409, 'The ticket was updated by another request. Reload and retry.')
        }

        await transaction.ticketHistory.create({
          data: {
            ticketId,
            actorId: actor.id,
            action:
              input.status === 'RESOLVED'
                ? 'RESOLVED'
                : input.status === 'CLOSED'
                  ? 'CLOSED'
                  : 'STATUS_CHANGED',
            oldValue: current.status,
            newValue: input.status,
            note: input.note?.trim() || null,
          },
        })
        if (input.status === 'RESOLVED') {
          const slaUpdate = await transaction.ticketSla.updateMany({
            where: { ticketId, resolutionAt: null },
            data: { resolutionAt: timestamp },
          })
          if (slaUpdate.count !== 1) {
            throw createHttpError(409, 'SLA tracking is unavailable for this ticket. Reload and retry.')
          }
        }
        const notifications = []
        if (actor.id !== current.customerId) {
          notifications.push(
            await createNotification(transaction, {
              userId: current.customerId,
              ticketId,
              type: input.status === 'RESOLVED' ? 'TICKET_RESOLVED' : 'TICKET_STATUS_CHANGED',
              title: input.status === 'RESOLVED' ? 'Ticket resolved' : 'Ticket status updated',
              message: `Ticket ${current.ticketNumber} is now ${input.status.toLowerCase().replaceAll('_', ' ')}.`,
            }),
          )
        }
        if (current.assignedAgentId && actor.id !== current.assignedAgentId) {
          notifications.push(
            await createNotification(transaction, {
              userId: current.assignedAgentId,
              ticketId,
              type: 'TICKET_STATUS_CHANGED',
              title: 'Ticket status updated',
              message: `Ticket ${current.ticketNumber} is now ${input.status.toLowerCase().replaceAll('_', ' ')}.`,
            }),
          )
        }
        const adminIds = await getActiveAdminIds(transaction)
        return {
          ticket: await transaction.ticket.findUnique({
            where: { id: ticketId },
            select: ticketSummary,
          }),
          notifications,
          recipientIds: [current.customerId, current.assignedAgentId, ...adminIds],
        }
      },
      { isolationLevel: 'Serializable' },
    )
    publishNotifications(committed.notifications)
    publishTicketUpdate(
      committed.recipientIds,
      ticketId,
      input.status === 'RESOLVED' ? 'resolved' : 'status_changed',
    )
    return committed.ticket
  } catch (error) {
    throwTransactionConflict(error)
  }
}

export async function addTicketComment(ticketId, actor, input) {
  if (input.isInternal && !['AGENT', 'ADMIN'].includes(actor.role)) {
    throw createHttpError(403, 'Only agents and administrators can create internal notes')
  }

  try {
    const committed = await prisma.$transaction(
      async (transaction) => {
        const ticket = await transaction.ticket.findUnique({
          where: { id: ticketId },
          select: {
            id: true,
            ticketNumber: true,
            customerId: true,
            assignedAgentId: true,
            status: true,
          },
        })
        if (!ticket) throw createHttpError(404, 'Ticket not found')
        if (!canAccessTicket(ticket, actor)) {
          throw createHttpError(403, 'You do not have permission to access this ticket')
        }
        if (actor.role === 'AGENT' && ticket.assignedAgentId !== actor.id) {
          throw createHttpError(403, 'Only the assigned agent can comment on this ticket')
        }

        const comment = await transaction.comment.create({
          data: {
            ticketId: ticket.id,
            authorId: actor.id,
            body: input.body,
            isInternal: input.isInternal,
          },
          select: {
            id: true,
            body: true,
            isInternal: true,
            createdAt: true,
            author: { select: { id: true, fullName: true, role: true } },
          },
        })
        if (['AGENT', 'ADMIN'].includes(actor.role) && !input.isInternal) {
          await transaction.ticketSla.updateMany({
            where: { ticketId: ticket.id, firstResponseAt: null },
            data: { firstResponseAt: comment.createdAt },
          })
        }
        const notifications = []
        if (!input.isInternal && actor.id !== ticket.customerId) {
          notifications.push(
            await createNotification(transaction, {
              userId: ticket.customerId,
              ticketId,
              type: 'TICKET_COMMENT',
              title: 'New support reply',
              message: `Support replied to ticket ${ticket.ticketNumber}.`,
            }),
          )
        } else if (!input.isInternal && ticket.assignedAgentId && actor.id !== ticket.assignedAgentId) {
          notifications.push(
            await createNotification(transaction, {
              userId: ticket.assignedAgentId,
              ticketId,
              type: 'TICKET_COMMENT',
              title: 'New customer comment',
              message: `A customer commented on ticket ${ticket.ticketNumber}.`,
            }),
          )
        }
        const adminIds = await getActiveAdminIds(transaction)
        const staffRecipients = input.isInternal
          ? [ticket.assignedAgentId, ...adminIds.filter((id) => id !== actor.id)]
          : [ticket.customerId, ticket.assignedAgentId, ...adminIds]
        return { comment, notifications, recipientIds: staffRecipients }
      },
      { isolationLevel: 'Serializable' },
    )
    publishNotifications(committed.notifications)
    publishTicketUpdate(
      committed.recipientIds,
      ticketId,
      input.isInternal ? 'internal_note' : 'public_comment',
    )
    return committed.comment
  } catch (error) {
    throwTransactionConflict(error)
  }
}

export async function getTicketHistory(ticketId, user) {
  await getAccessibleTicket(ticketId, user, {
    select: { id: true, customerId: true, assignedAgentId: true, status: true },
  })
  return prisma.ticketHistory.findMany({
    where: { ticketId },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    select: {
      id: true,
      action: true,
      oldValue: true,
      newValue: true,
      note: true,
      createdAt: true,
      actor: {
        select: { id: true, fullName: true, role: true },
      },
    },
  })
}
