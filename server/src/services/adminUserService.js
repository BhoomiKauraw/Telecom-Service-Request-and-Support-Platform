import { prisma } from '../config/prisma.js'
import { createHttpError } from '../utils/auth.js'

const safeUserFields = {
  id: true,
  fullName: true,
  email: true,
  phone: true,
  role: true,
  isActive: true,
  createdAt: true,
  updatedAt: true,
}

function throwTransactionConflict(error) {
  if (error?.code === 'P2034') {
    throw createHttpError(409, 'Another administrator changed this account. Reload and retry.')
  }
  throw error
}

function pagination(page, pageSize, total) {
  return { page, pageSize, total, totalPages: Math.ceil(total / pageSize) }
}

export async function listAdminUsers(filters) {
  const where = {
    ...(filters.role ? { role: filters.role } : {}),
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
  const [total, users] = await prisma.$transaction([
    prisma.user.count({ where }),
    prisma.user.findMany({
      where,
      skip,
      take: filters.pageSize,
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
      select: {
        ...safeUserFields,
        _count: { select: { customerTickets: true, assignedTickets: true } },
      },
    }),
  ])
  return {
    users: users.map(({ _count, ...user }) => ({
      ...user,
      customerTicketCount: _count.customerTickets,
      assignedTicketCount: _count.assignedTickets,
    })),
    pagination: pagination(filters.page, filters.pageSize, total),
  }
}

export async function getAdminUser(userId, filters) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      ...safeUserFields,
      _count: { select: { customerTickets: true, assignedTickets: true } },
    },
  })
  if (!user) throw createHttpError(404, 'User not found')

  const where = { customerId: userId }
  const skip = (filters.page - 1) * filters.pageSize
  const [total, tickets] = await prisma.$transaction([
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
        category: { select: { id: true, name: true } },
      },
    }),
  ])
  const { _count, ...safeUser } = user
  return {
    user: {
      ...safeUser,
      customerTicketCount: _count.customerTickets,
      assignedTicketCount: _count.assignedTickets,
    },
    tickets,
    pagination: pagination(filters.page, filters.pageSize, total),
  }
}

export async function setAdminUserStatus(userId, actor, isActive) {
  try {
    return await prisma.$transaction(
      async (transaction) => {
        const current = await transaction.user.findUnique({
          where: { id: userId },
          select: { ...safeUserFields },
        })
        if (!current) throw createHttpError(404, 'User not found')
        if (actor.id === userId && !isActive) {
          throw createHttpError(400, 'You cannot deactivate your own administrator account')
        }
        if (current.isActive === isActive) return current

        if (current.role === 'ADMIN' && current.isActive && !isActive) {
          const activeAdministrators = await transaction.user.count({
            where: { role: 'ADMIN', isActive: true },
          })
          if (activeAdministrators <= 1) {
            throw createHttpError(409, 'The last active administrator cannot be deactivated')
          }
        }

        const updated = await transaction.user.updateMany({
          where: { id: userId, isActive: current.isActive },
          data: { isActive },
        })
        if (updated.count !== 1) {
          throw createHttpError(409, 'Another administrator changed this account. Reload and retry.')
        }
        return transaction.user.findUnique({
          where: { id: userId },
          select: safeUserFields,
        })
      },
      { isolationLevel: 'Serializable' },
    )
  } catch (error) {
    throwTransactionConflict(error)
  }
}
