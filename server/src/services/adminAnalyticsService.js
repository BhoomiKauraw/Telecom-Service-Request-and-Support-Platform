import { prisma } from '../config/prisma.js'
import { resolveDateRange } from './adminSlaService.js'

const statuses = ['OPEN', 'ASSIGNED', 'IN_PROGRESS', 'RESOLVED', 'CLOSED']
const priorities = ['LOW', 'MEDIUM', 'HIGH', 'URGENT']

export async function getAdminAnalytics(filters) {
  const { from, to } = resolveDateRange(filters)
  const where = { createdAt: { gte: from, lt: to } }
  const [
    totalTickets,
    statusGroups,
    priorityGroups,
    categoryGroups,
    averageRows,
    dailyTrend,
    weeklyTrend,
    slaRows,
    agentGroups,
  ] = await Promise.all([
    prisma.ticket.count({ where }),
    prisma.ticket.groupBy({ by: ['status'], where, _count: { _all: true } }),
    prisma.ticket.groupBy({ by: ['priority'], where, _count: { _all: true } }),
    prisma.ticket.groupBy({ by: ['categoryId'], where, _count: { _all: true } }),
    prisma.$queryRaw`
      SELECT AVG(EXTRACT(EPOCH FROM (ticket."resolvedAt" - ticket."createdAt")) / 60)::float8 AS "averageResolutionMinutes"
      FROM "Ticket" AS ticket
      WHERE ticket."createdAt" >= ${from}
        AND ticket."createdAt" < ${to}
        AND ticket."resolvedAt" IS NOT NULL
    `,
    prisma.$queryRaw`
      SELECT date_trunc('day', ticket."createdAt") AS "date", COUNT(*)::int AS "count"
      FROM "Ticket" AS ticket
      WHERE ticket."createdAt" >= ${from} AND ticket."createdAt" < ${to}
      GROUP BY "date"
      ORDER BY "date"
    `,
    prisma.$queryRaw`
      SELECT date_trunc('week', ticket."createdAt") AS "date", COUNT(*)::int AS "count"
      FROM "Ticket" AS ticket
      WHERE ticket."createdAt" >= ${from} AND ticket."createdAt" < ${to}
      GROUP BY "date"
      ORDER BY "date"
    `,
    prisma.$queryRaw`
      SELECT
        COUNT(*) FILTER (
          WHERE sla."firstResponseAt" IS NOT NULL OR sla."firstResponseDueAt" < CURRENT_TIMESTAMP
        )::int AS "responseEligible",
        COUNT(*) FILTER (
          WHERE sla."firstResponseAt" IS NOT NULL
            AND sla."firstResponseAt" <= sla."firstResponseDueAt"
        )::int AS "responseMet",
        COUNT(*) FILTER (
          WHERE sla."resolutionAt" IS NOT NULL OR sla."resolutionDueAt" < CURRENT_TIMESTAMP
        )::int AS "resolutionEligible",
        COUNT(*) FILTER (
          WHERE sla."resolutionAt" IS NOT NULL
            AND sla."resolutionAt" <= sla."resolutionDueAt"
        )::int AS "resolutionMet"
      FROM "TicketSla" AS sla
      JOIN "Ticket" AS ticket ON ticket."id" = sla."ticketId"
      WHERE ticket."createdAt" >= ${from} AND ticket."createdAt" < ${to}
    `,
    prisma.ticket.groupBy({
      by: ['assignedAgentId', 'status'],
      where: { ...where, assignedAgentId: { not: null } },
      _count: { _all: true },
    }),
  ])
  const categoryIds = categoryGroups.map((group) => group.categoryId)
  const categories = categoryIds.length
    ? await prisma.category.findMany({
        where: { id: { in: categoryIds } },
        select: { id: true, name: true },
      })
    : []
  const categoryNames = new Map(categories.map((category) => [category.id, category.name]))
  const statusCounts = Object.fromEntries(statuses.map((status) => [status, 0]))
  const priorityCounts = Object.fromEntries(priorities.map((priority) => [priority, 0]))
  for (const group of statusGroups) statusCounts[group.status] = group._count._all
  for (const group of priorityGroups) priorityCounts[group.priority] = group._count._all

  const agentCounts = new Map()
  for (const group of agentGroups) {
    const counts = agentCounts.get(group.assignedAgentId) || {
      unresolvedTicketCount: 0,
      resolvedTicketCount: 0,
    }
    if (['OPEN', 'ASSIGNED', 'IN_PROGRESS'].includes(group.status)) {
      counts.unresolvedTicketCount += group._count._all
    } else {
      counts.resolvedTicketCount += group._count._all
    }
    agentCounts.set(group.assignedAgentId, counts)
  }
  const agentIds = [...agentCounts.keys()]
  const agentUsers = agentIds.length
    ? await prisma.user.findMany({
        where: { id: { in: agentIds }, role: 'AGENT' },
        select: { id: true, fullName: true, isActive: true },
        orderBy: { fullName: 'asc' },
      })
    : []
  const compliance = slaRows[0] || {
    responseEligible: 0,
    responseMet: 0,
    resolutionEligible: 0,
    resolutionMet: 0,
  }
  const eligible =
    compliance.responseEligible + compliance.resolutionEligible
  const met = compliance.responseMet + compliance.resolutionMet

  return {
    range: { from, to },
    totalTickets,
    statusCounts,
    openTickets: statusCounts.OPEN + statusCounts.ASSIGNED,
    inProgressTickets: statusCounts.IN_PROGRESS,
    resolvedTickets: statusCounts.RESOLVED + statusCounts.CLOSED,
    averageResolutionMinutes: averageRows[0]?.averageResolutionMinutes ?? null,
    priorityVolume: priorities.map((priority) => ({
      priority,
      count: priorityCounts[priority],
    })),
    categoryVolume: categoryGroups.map((group) => ({
      categoryId: group.categoryId,
      categoryName: categoryNames.get(group.categoryId) || 'Unknown category',
      count: group._count._all,
    })),
    dailyTrend: dailyTrend.map((row) => ({ date: row.date, count: row.count })),
    weeklyTrend: weeklyTrend.map((row) => ({ date: row.date, count: row.count })),
    slaCompliance: {
      percentage: eligible ? Math.round((met / eligible) * 10000) / 100 : null,
      eligibleObligations: eligible,
      metObligations: met,
      responseEligible: compliance.responseEligible,
      responseMet: compliance.responseMet,
      resolutionEligible: compliance.resolutionEligible,
      resolutionMet: compliance.resolutionMet,
    },
    agentWorkload: agentUsers.map((agent) => ({
      ...agent,
      ...agentCounts.get(agent.id),
    })),
  }
}
