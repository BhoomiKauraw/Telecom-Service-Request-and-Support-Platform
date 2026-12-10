import { prisma } from '../config/prisma.js'

export async function listActiveAgents() {
  const agents = await prisma.user.findMany({
    where: { role: 'AGENT', isActive: true },
    orderBy: { fullName: 'asc' },
    select: {
      id: true,
      fullName: true,
      email: true,
      _count: {
        select: {
          assignedTickets: {
            where: { status: { not: 'CLOSED' } },
          },
        },
      },
    },
  })

  return agents.map(({ _count, ...agent }) => ({
    ...agent,
    activeTicketCount: _count.assignedTickets,
  }))
}
