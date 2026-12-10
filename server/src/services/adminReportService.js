import { prisma } from '../config/prisma.js'
import { resolveDateRange } from './adminSlaService.js'

export function makeCsv(headers, rows) {
  const csvCell = (value) => {
    let text = value === null || value === undefined ? '' : String(value)
    if (/^[\t\r\n ]*[=+\-@]/.test(text)) text = `'${text}`
    return `"${text.replaceAll('"', '""')}"`
  }
  return [headers, ...rows]
    .map((row) => row.map(csvCell).join(','))
    .join('\r\n')
}

export async function getTicketReport(filters) {
  const { from, to } = resolveDateRange(filters)
  const tickets = await prisma.ticket.findMany({
    where: { createdAt: { gte: from, lt: to } },
    orderBy: { createdAt: 'asc' },
    select: {
      ticketNumber: true,
      subject: true,
      status: true,
      priority: true,
      createdAt: true,
      resolvedAt: true,
      category: { select: { name: true } },
      assignedAgent: { select: { fullName: true } },
    },
  })
  return {
    headers: [
      'ticketNumber',
      'subject',
      'status',
      'priority',
      'category',
      'assignedAgent',
      'createdAt',
      'resolvedAt',
    ],
    rows: tickets.map((ticket) => [
      ticket.ticketNumber,
      ticket.subject,
      ticket.status,
      ticket.priority,
      ticket.category.name,
      ticket.assignedAgent?.fullName || '',
      ticket.createdAt.toISOString(),
      ticket.resolvedAt?.toISOString() || '',
    ]),
  }
}

export async function getAgentPerformanceReport(filters) {
  const { from, to } = resolveDateRange(filters)
  const rows = await prisma.$queryRaw`
    SELECT
      agent."fullName" AS "agentName",
      COUNT(ticket."id")::int AS "assignedTickets",
      COUNT(ticket."id") FILTER (
        WHERE ticket."status" IN ('OPEN', 'ASSIGNED', 'IN_PROGRESS')
      )::int AS "unresolvedTickets",
      COUNT(ticket."id") FILTER (
        WHERE ticket."status" IN ('RESOLVED', 'CLOSED')
      )::int AS "resolvedTickets",
      AVG(EXTRACT(EPOCH FROM (ticket."resolvedAt" - ticket."createdAt")) / 60)
        FILTER (WHERE ticket."resolvedAt" IS NOT NULL)::float8 AS "averageResolutionMinutes"
    FROM "User" AS agent
    LEFT JOIN "Ticket" AS ticket
      ON ticket."assignedAgentId" = agent."id"
      AND ticket."createdAt" >= ${from}
      AND ticket."createdAt" < ${to}
    WHERE agent."role" = 'AGENT'
    GROUP BY agent."id", agent."fullName"
    ORDER BY agent."fullName"
  `
  return {
    headers: [
      'agentName',
      'assignedTickets',
      'unresolvedTickets',
      'resolvedTickets',
      'averageResolutionMinutes',
    ],
    rows: rows.map((row) => [
      row.agentName,
      row.assignedTickets,
      row.unresolvedTickets,
      row.resolvedTickets,
      row.averageResolutionMinutes === null
        ? ''
        : Math.round(row.averageResolutionMinutes * 100) / 100,
    ]),
  }
}
