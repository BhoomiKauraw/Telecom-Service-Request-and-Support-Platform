import bcrypt from 'bcrypt'
import { prisma } from '../config/prisma.js'
import { createHttpError } from '../utils/auth.js'

const agentFields = {
  id: true,
  fullName: true,
  email: true,
  phone: true,
  role: true,
  isActive: true,
  createdAt: true,
  updatedAt: true,
}

const openStatuses = ['OPEN', 'ASSIGNED', 'IN_PROGRESS']

function pagination(page, pageSize, total) {
  return { page, pageSize, total, totalPages: Math.ceil(total / pageSize) }
}

function throwTransactionConflict(error) {
  if (error?.code === 'P2034') {
    throw createHttpError(409, 'Another administrator changed this agent. Reload and retry.')
  }
  throw error
}

export async function listAdminAgents(filters) {
  const where = {
    role: 'AGENT',
    ...(filters.isActive === undefined ? {} : { isActive: filters.isActive }),
    ...(filters.search
      ? {
          OR: [
            { fullName: { contains: filters.search, mode: 'insensitive' } },
            { email: { contains: filters.search, mode: 'insensitive' } },
          ],
        }
      : {}),
  }
  const skip = (filters.page - 1) * filters.pageSize
  const [total, agents] = await prisma.$transaction([
    prisma.user.count({ where }),
    prisma.user.findMany({
      where,
      skip,
      take: filters.pageSize,
      orderBy: [{ fullName: 'asc' }, { id: 'asc' }],
      select: {
        ...agentFields,
        _count: {
          select: {
            assignedTickets: true,
          },
        },
      },
    }),
  ])

  const groupedTickets = agents.length
    ? await prisma.ticket.groupBy({
        by: ['assignedAgentId', 'status'],
        where: { assignedAgentId: { in: agents.map((agent) => agent.id) } },
        _count: { _all: true },
      })
    : []
  const countsByAgent = new Map()
  for (const row of groupedTickets) {
    const counts = countsByAgent.get(row.assignedAgentId) || {
      unresolvedTicketCount: 0,
      resolvedTicketCount: 0,
    }
    if (openStatuses.includes(row.status)) counts.unresolvedTicketCount += row._count._all
    if (row.status === 'RESOLVED' || row.status === 'CLOSED') {
      counts.resolvedTicketCount += row._count._all
    }
    countsByAgent.set(row.assignedAgentId, counts)
  }
  const workload = agents.map((agent) => ({
    ...agentFieldsFrom(agent),
    assignedTicketCount: agent._count.assignedTickets,
    unresolvedTicketCount: countsByAgent.get(agent.id)?.unresolvedTicketCount || 0,
    resolvedTicketCount: countsByAgent.get(agent.id)?.resolvedTicketCount || 0,
  }))

  return {
    agents: workload,
    pagination: pagination(filters.page, filters.pageSize, total),
  }
}

function agentFieldsFrom(agent) {
  const { _count, ...fields } = agent
  return fields
}

export async function getAdminAgent(agentId, filters) {
  const agent = await prisma.user.findFirst({
    where: { id: agentId, role: 'AGENT' },
    select: agentFields,
  })
  if (!agent) throw createHttpError(404, 'Agent not found')

  const where = {
    assignedAgentId: agentId,
    ...(filters.status ? { status: filters.status } : {}),
  }
  const skip = (filters.page - 1) * filters.pageSize
  const [total, tickets, assignedTicketCount, unresolvedTicketCount, resolvedTicketCount] =
    await Promise.all([
      prisma.ticket.count({ where }),
      prisma.ticket.findMany({
        where,
        skip,
        take: filters.pageSize,
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        select: {
          id: true,
          ticketNumber: true,
          subject: true,
          status: true,
          priority: true,
          createdAt: true,
          resolvedAt: true,
          category: { select: { name: true } },
        },
      }),
      prisma.ticket.count({ where: { assignedAgentId: agentId } }),
      prisma.ticket.count({ where: { assignedAgentId: agentId, status: { in: openStatuses } } }),
      prisma.ticket.count({
        where: { assignedAgentId: agentId, status: { in: ['RESOLVED', 'CLOSED'] } },
      }),
    ])
  return {
    agent: {
      ...agent,
      assignedTicketCount,
      unresolvedTicketCount,
      resolvedTicketCount,
    },
    tickets,
    pagination: pagination(filters.page, filters.pageSize, total),
  }
}

export async function createAdminAgent(input) {
  const passwordHash = await bcrypt.hash(input.password, 12)
  try {
    return await prisma.user.create({
      data: {
        fullName: input.fullName,
        email: input.email,
        passwordHash,
        phone: input.phone || null,
        role: 'AGENT',
        isActive: true,
      },
      select: agentFields,
    })
  } catch (error) {
    if (error?.code === 'P2002') {
      throw createHttpError(409, 'An account with this email already exists')
    }
    throw error
  }
}

export async function setAdminAgentStatus(agentId, isActive) {
  try {
    return await prisma.$transaction(
      async (transaction) => {
        const current = await transaction.user.findFirst({
          where: { id: agentId, role: 'AGENT' },
          select: { ...agentFields },
        })
        if (!current) throw createHttpError(404, 'Agent not found')
        if (current.isActive === isActive) return current

        const updated = await transaction.user.updateMany({
          where: { id: agentId, role: 'AGENT', isActive: current.isActive },
          data: { isActive },
        })
        if (updated.count !== 1) {
          throw createHttpError(409, 'Another administrator changed this agent. Reload and retry.')
        }
        return transaction.user.findUnique({
          where: { id: agentId },
          select: agentFields,
        })
      },
      { isolationLevel: 'Serializable' },
    )
  } catch (error) {
    throwTransactionConflict(error)
  }
}
