import { prisma } from '../config/prisma.js'
import { createHttpError } from '../utils/auth.js'

const priorityOrder = ['LOW', 'MEDIUM', 'HIGH', 'URGENT']
const activeStatuses = ['OPEN', 'ASSIGNED', 'IN_PROGRESS']

function parseDate(value, endOfDate = false) {
  if (!value) return undefined
  const dateOnly = /^\d{4}-\d{2}-\d{2}$/.test(value)
  const date = new Date(dateOnly ? `${value}T00:00:00.000Z` : value)
  if (Number.isNaN(date.getTime())) throw createHttpError(400, 'Invalid date range')
  if (dateOnly && date.toISOString().slice(0, 10) !== value) {
    throw createHttpError(400, 'Invalid date range')
  }
  if (dateOnly && endOfDate) date.setUTCDate(date.getUTCDate() + 1)
  return date
}

export function resolveDateRange(filters = {}) {
  const now = new Date()
  const from = parseDate(filters.from) || new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000)
  const to = parseDate(filters.to, true) || now
  if (from >= to) throw createHttpError(400, 'The start date must be before the end date')
  if (to - from > 366 * 24 * 60 * 60 * 1000) {
    throw createHttpError(400, 'Date ranges cannot exceed 366 days')
  }
  return { from, to }
}

export async function listSlaPolicies() {
  const policies = await prisma.slaPolicy.findMany({
    orderBy: { priority: 'asc' },
    select: {
      priority: true,
      firstResponseMinutes: true,
      resolutionMinutes: true,
      updatedAt: true,
    },
  })
  return policies.sort((left, right) => priorityOrder.indexOf(left.priority) - priorityOrder.indexOf(right.priority))
}

export async function updateSlaPolicy(priority, input) {
  const policy = await prisma.slaPolicy.findUnique({
    where: { priority },
    select: { id: true },
  })
  if (!policy) throw createHttpError(404, 'SLA policy not found')
  return prisma.slaPolicy.update({
    where: { priority },
    data: input,
    select: {
      priority: true,
      firstResponseMinutes: true,
      resolutionMinutes: true,
      updatedAt: true,
    },
  })
}

export async function getSlaOverview() {
  const now = new Date()
  const approachingLimit = new Date(now.getTime() + 60 * 60 * 1000)
  const activeTicket = { ticket: { status: { in: activeStatuses } } }
  const responseOverdue = {
    ...activeTicket,
    firstResponseAt: null,
    firstResponseDueAt: { lt: now },
  }
  const resolutionOverdue = {
    ...activeTicket,
    resolutionAt: null,
    resolutionDueAt: { lt: now },
  }
  const responseApproaching = {
    ...activeTicket,
    firstResponseAt: null,
    firstResponseDueAt: { gte: now, lte: approachingLimit },
  }
  const resolutionApproaching = {
    ...activeTicket,
    resolutionAt: null,
    resolutionDueAt: { gte: now, lte: approachingLimit },
  }

  const [responseBreached, resolutionBreached, responseCount, resolutionCount, approaching] =
    await Promise.all([
      prisma.ticketSla.count({ where: responseOverdue }),
      prisma.ticketSla.count({ where: resolutionOverdue }),
      prisma.ticketSla.count({ where: responseApproaching }),
      prisma.ticketSla.count({ where: resolutionApproaching }),
      prisma.ticketSla.findMany({
        where: {
          ...activeTicket,
          OR: [responseApproaching, resolutionApproaching].map(({ ticket, ...where }) => where),
        },
        orderBy: [{ firstResponseDueAt: 'asc' }, { resolutionDueAt: 'asc' }],
        take: 20,
        select: {
          priority: true,
          firstResponseAt: true,
          firstResponseDueAt: true,
          resolutionAt: true,
          resolutionDueAt: true,
          ticket: {
            select: {
              id: true,
              ticketNumber: true,
              subject: true,
              status: true,
              assignedAgent: { select: { id: true, fullName: true } },
            },
          },
        },
      }),
    ])

  const upcoming = approaching.map((item) => {
    const responseDue =
      !item.firstResponseAt &&
      item.firstResponseDueAt >= now &&
      item.firstResponseDueAt <= approachingLimit
    const resolutionDue =
      !item.resolutionAt &&
      item.resolutionDueAt >= now &&
      item.resolutionDueAt <= approachingLimit
    return {
      ticket: item.ticket,
      priority: item.priority,
      firstResponseDueAt: item.firstResponseDueAt,
      resolutionDueAt: item.resolutionDueAt,
      approaching: [
        ...(responseDue ? ['FIRST_RESPONSE'] : []),
        ...(resolutionDue ? ['RESOLUTION'] : []),
      ],
    }
  })

  return {
    checkedAt: now,
    responseBreached,
    resolutionBreached,
    approachingCount: responseCount + resolutionCount,
    approaching: upcoming,
  }
}

export async function getSlaReport(filters) {
  const { from, to } = resolveDateRange(filters)
  const rows = await prisma.ticketSla.findMany({
    where: { ticket: { createdAt: { gte: from, lt: to } } },
    orderBy: { ticket: { createdAt: 'asc' } },
    select: {
      priority: true,
      firstResponseDueAt: true,
      resolutionDueAt: true,
      firstResponseAt: true,
      resolutionAt: true,
      ticket: {
        select: {
          ticketNumber: true,
          subject: true,
          status: true,
          createdAt: true,
        },
      },
    },
  })
  const now = new Date()
  return {
    range: { from, to },
    rows: rows.map((row) => {
      const responseBreached = row.firstResponseAt
        ? row.firstResponseAt > row.firstResponseDueAt
        : row.firstResponseDueAt < now
      const resolved = ['RESOLVED', 'CLOSED'].includes(row.ticket.status)
      const resolutionBreached = row.resolutionAt
        ? row.resolutionAt > row.resolutionDueAt
        : !resolved && row.resolutionDueAt < now
      return {
        ...row,
        responseMinutes: row.firstResponseAt
          ? Math.max(0, (row.firstResponseAt - row.ticket.createdAt) / 60_000)
          : null,
        resolutionMinutes: row.resolutionAt
          ? Math.max(0, (row.resolutionAt - row.ticket.createdAt) / 60_000)
          : null,
        responseBreached,
        resolutionBreached,
      }
    }),
  }
}
