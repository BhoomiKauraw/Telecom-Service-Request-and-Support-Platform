import assert from 'node:assert/strict'
import { randomBytes, randomUUID } from 'node:crypto'
import { after, before, test } from 'node:test'
import jwt from 'jsonwebtoken'

process.env.JWT_SECRET = randomBytes(32).toString('hex')
process.env.JWT_EXPIRES_IN = '15m'

const [{ default: app }, { prisma }, { authCookieName }] = await Promise.all([
  import('../src/app.js'),
  import('../src/config/prisma.js'),
  import('../src/utils/auth.js'),
])

const runId = randomUUID()
const users = {}
const ticketIds = new Set()
let category
let server
let baseUrl

function listen(application) {
  return new Promise((resolve, reject) => {
    const listener = application.listen(0)
    listener.once('listening', () => resolve(listener))
    listener.once('error', reject)
  })
}

function sessionCookie(user) {
  const token = jwt.sign({}, process.env.JWT_SECRET, {
    algorithm: 'HS256',
    subject: user.id,
    expiresIn: '15m',
  })
  return `${authCookieName}=${token}`
}

async function call(path, user, method = 'GET', body) {
  return fetch(`${baseUrl}${path}`, {
    method,
    headers: {
      cookie: sessionCookie(user),
      ...(body ? { 'content-type': 'application/json' } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  })
}

async function createTicket(user = users.customer, overrides = {}) {
  const response = await call('/api/tickets', user, 'POST', {
    subject: 'Intermittent mobile network',
    description: 'Calls are dropping in my area.',
    categoryId: category.id,
    ...overrides,
  })
  const result = await response.json()
  if (result.ticket?.id) ticketIds.add(result.ticket.id)
  return { response, result }
}

before(async () => {
  await prisma.$queryRaw`SELECT 1`
  const roles = [
    ['customer', 'CUSTOMER'],
    ['otherCustomer', 'CUSTOMER'],
    ['agent', 'AGENT'],
    ['otherAgent', 'AGENT'],
    ['admin', 'ADMIN'],
  ]
  for (const [key, role] of roles) {
    users[key] = await prisma.user.create({
      data: {
        fullName: `Ticket Test ${key}`,
        email: `ticket-${key}-${runId}@example.test`,
        passwordHash: 'test-only-hash',
        role,
      },
      select: { id: true, fullName: true, email: true, role: true },
    })
  }
  category = await prisma.category.create({
    data: {
      name: `Ticket Test ${runId}`,
      description: 'Test category',
    },
    select: { id: true, name: true },
  })
  server = await listen(app)
  baseUrl = `http://127.0.0.1:${server.address().port}`
})

after(async () => {
  if (server) {
    server.closeAllConnections()
    await new Promise((resolve) => server.close(resolve))
  }
  const ids = [...ticketIds]
  if (ids.length) {
    await prisma.ticketSla.deleteMany({ where: { ticketId: { in: ids } } })
    await prisma.comment.deleteMany({ where: { ticketId: { in: ids } } })
    await prisma.ticketHistory.deleteMany({ where: { ticketId: { in: ids } } })
    await prisma.notification.deleteMany({ where: { ticketId: { in: ids } } })
    await prisma.ticket.deleteMany({ where: { id: { in: ids } } })
  }
  if (users.customer) {
    await prisma.user.deleteMany({
      where: { id: { in: Object.values(users).map(({ id }) => id) } },
    })
  }
  if (category) await prisma.category.delete({ where: { id: category.id } })
  await prisma.$disconnect()
})

test('customers create open tickets with secure numbers and transactional history', async () => {
  const { response, result } = await createTicket(users.customer)
  assert.equal(response.status, 201)
  assert.match(result.ticket.ticketNumber, /^TSP-\d{4}-[A-F0-9]{12}$/)
  assert.equal(result.ticket.status, 'OPEN')
  assert.equal(result.ticket.priority, 'MEDIUM')
  assert.equal(result.ticket.customerId, users.customer.id)
  assert.equal('passwordHash' in result.ticket.customer, false)

  const history = await prisma.ticketHistory.findMany({
    where: { ticketId: result.ticket.id },
    select: { action: true, oldValue: true, newValue: true, actorId: true },
  })
  assert.deepEqual(history, [
    {
      action: 'TICKET_CREATED',
      oldValue: null,
      newValue: 'OPEN',
      actorId: users.customer.id,
    },
  ])
})

test('ticket creation rejects missing and inactive categories', async () => {
  const response = await call('/api/tickets', users.customer, 'POST', {
    subject: 'Invalid category',
    description: 'Category is not real.',
    categoryId: randomUUID(),
  })
  assert.equal(response.status, 400)

  const inactiveCategory = await prisma.category.create({
    data: {
      name: `Inactive Ticket Test ${runId}`,
      description: 'Inactive test category',
      isActive: false,
    },
    select: { id: true },
  })
  const inactiveResponse = await call('/api/tickets', users.customer, 'POST', {
    subject: 'Inactive category',
    description: 'Category has been disabled.',
    categoryId: inactiveCategory.id,
  })
  await prisma.category.delete({ where: { id: inactiveCategory.id } })
  assert.equal(inactiveResponse.status, 400)
})

test('customers cannot view another customer ticket', async () => {
  const { result } = await createTicket(users.otherCustomer)
  const response = await call(`/api/tickets/${result.ticket.id}`, users.customer)
  assert.equal(response.status, 403)
})

test('agents can view available and personally assigned tickets but not other agents work', async () => {
  const { result: available } = await createTicket(users.customer, {
    subject: `Available ${runId}`,
  })
  const { result: own } = await createTicket(users.customer, { subject: `Own ${runId}` })
  const { result: other } = await createTicket(users.customer, { subject: `Other ${runId}` })
  await call(`/api/tickets/${own.ticket.id}/assign`, users.admin, 'PATCH', {
    assignedAgentId: users.agent.id,
  })
  await call(`/api/tickets/${other.ticket.id}/assign`, users.admin, 'PATCH', {
    assignedAgentId: users.otherAgent.id,
  })

  const availableDetails = await call(`/api/tickets/${available.ticket.id}`, users.agent)
  const ownDetails = await call(`/api/tickets/${own.ticket.id}`, users.agent)
  const otherDetails = await call(`/api/tickets/${other.ticket.id}`, users.agent)
  assert.equal(availableDetails.status, 200)
  assert.equal(ownDetails.status, 200)
  assert.equal(otherDetails.status, 403)
  assert.equal(
    (await call(`/api/tickets/${available.ticket.id}/history`, users.agent)).status,
    200,
  )
  assert.equal(
    (await call(`/api/tickets/${other.ticket.id}/history`, users.agent)).status,
    403,
  )
  assert.equal(
    (
      await call(`/api/tickets/${available.ticket.id}/comments`, users.agent, 'POST', {
        body: 'Claim required before commenting.',
      })
    ).status,
    403,
  )

  const list = await call(`/api/tickets?search=${runId}&pageSize=100`, users.agent)
  const listedIds = (await list.json()).tickets.map(({ id }) => id)
  assert.ok(listedIds.includes(available.ticket.id))
  assert.ok(listedIds.includes(own.ticket.id))
  assert.ok(!listedIds.includes(other.ticket.id))
})

test('administrators can view tickets across customer ownership', async () => {
  const { result } = await createTicket(users.otherCustomer)
  const response = await call(`/api/tickets/${result.ticket.id}`, users.admin)
  assert.equal(response.status, 200)
  assert.equal((await response.json()).ticket.id, result.ticket.id)
})

test('administrators assign active agents and create assignment history', async () => {
  const { result } = await createTicket()
  const response = await call(
    `/api/tickets/${result.ticket.id}/assign`,
    users.admin,
    'PATCH',
    { assignedAgentId: users.agent.id },
  )
  const body = await response.json()
  assert.equal(response.status, 200)
  assert.equal(body.ticket.status, 'ASSIGNED')
  assert.equal(body.ticket.assignedAgent.id, users.agent.id)

  const history = await prisma.ticketHistory.findFirst({
    where: { ticketId: result.ticket.id, action: 'ASSIGNED' },
    select: { oldValue: true, newValue: true, actorId: true },
  })
  assert.deepEqual(history, {
    oldValue: null,
    newValue: users.agent.id,
    actorId: users.admin.id,
  })
})

test('administrators can reassign work without resetting an in-progress status', async () => {
  const { result } = await createTicket()
  await call(`/api/tickets/${result.ticket.id}/assign`, users.admin, 'PATCH', {
    assignedAgentId: users.agent.id,
  })
  await call(`/api/tickets/${result.ticket.id}/status`, users.agent, 'PATCH', {
    status: 'IN_PROGRESS',
  })

  const reassigned = await call(
    `/api/tickets/${result.ticket.id}/assign`,
    users.admin,
    'PATCH',
    { assignedAgentId: users.otherAgent.id },
  )
  const body = await reassigned.json()
  assert.equal(reassigned.status, 200)
  assert.equal(body.ticket.status, 'IN_PROGRESS')
  assert.equal(body.ticket.assignedAgent.id, users.otherAgent.id)
})

test('only agents can claim an open ticket and claims record history and notifications', async () => {
  const { result } = await createTicket()
  const path = `/api/tickets/${result.ticket.id}/claim`
  assert.equal((await fetch(`${baseUrl}${path}`, { method: 'PATCH' })).status, 401)
  assert.equal((await call(path, users.customer, 'PATCH')).status, 403)
  assert.equal((await call(path, users.admin, 'PATCH')).status, 403)

  const response = await call(path, users.agent, 'PATCH')
  const body = await response.json()
  assert.equal(response.status, 200)
  assert.equal(body.ticket.status, 'ASSIGNED')
  assert.equal(body.ticket.assignedAgent.id, users.agent.id)

  const history = await prisma.ticketHistory.findFirst({
    where: { ticketId: result.ticket.id, action: 'ASSIGNED' },
    select: { oldValue: true, newValue: true, actorId: true },
  })
  assert.deepEqual(history, {
    oldValue: null,
    newValue: users.agent.id,
    actorId: users.agent.id,
  })
  const notifications = await prisma.notification.findMany({
    where: { ticketId: result.ticket.id, type: 'TICKET_ASSIGNED' },
    select: { userId: true, type: true },
  })
  assert.deepEqual(
    notifications.map(({ userId }) => userId).sort(),
    [users.customer.id, users.agent.id].sort(),
  )
})

test('assignment rejects a customer as the target agent', async () => {
  const { result } = await createTicket()
  const response = await call(
    `/api/tickets/${result.ticket.id}/assign`,
    users.admin,
    'PATCH',
    { assignedAgentId: users.customer.id },
  )
  assert.equal(response.status, 400)
})

test('assignment rejects an inactive agent', async () => {
  const { result } = await createTicket()
  await prisma.user.update({
    where: { id: users.otherAgent.id },
    data: { isActive: false },
  })
  const response = await call(
    `/api/tickets/${result.ticket.id}/assign`,
    users.admin,
    'PATCH',
    { assignedAgentId: users.otherAgent.id },
  )
  await prisma.user.update({
    where: { id: users.otherAgent.id },
    data: { isActive: true },
  })
  assert.equal(response.status, 400)
})

test('valid status transitions record old/new values and timestamps atomically', async () => {
  const { result } = await createTicket()
  await call(`/api/tickets/${result.ticket.id}/assign`, users.admin, 'PATCH', {
    assignedAgentId: users.agent.id,
  })
  const started = await call(`/api/tickets/${result.ticket.id}/status`, users.agent, 'PATCH', {
    status: 'IN_PROGRESS',
  })
  assert.equal(started.status, 200)

  const resolved = await call(`/api/tickets/${result.ticket.id}/status`, users.agent, 'PATCH', {
    status: 'RESOLVED',
    note: 'Network configuration restored.',
  })
  assert.equal(resolved.status, 200)
  const closed = await call(`/api/tickets/${result.ticket.id}/status`, users.customer, 'PATCH', {
    status: 'CLOSED',
  })
  assert.equal(closed.status, 200)
  const ticket = (await closed.json()).ticket
  assert.equal(ticket.status, 'CLOSED')
  assert.ok(ticket.resolvedAt)
  assert.ok(ticket.closedAt)

  const history = await prisma.ticketHistory.findMany({
    where: { ticketId: result.ticket.id, action: { in: ['STATUS_CHANGED', 'RESOLVED', 'CLOSED'] } },
    orderBy: { createdAt: 'asc' },
    select: { oldValue: true, newValue: true },
  })
  assert.deepEqual(history, [
    { oldValue: 'ASSIGNED', newValue: 'IN_PROGRESS' },
    { oldValue: 'IN_PROGRESS', newValue: 'RESOLVED' },
    { oldValue: 'RESOLVED', newValue: 'CLOSED' },
  ])
})

test('invalid status transitions are rejected', async () => {
  const { result } = await createTicket()
  const response = await call(`/api/tickets/${result.ticket.id}/status`, users.admin, 'PATCH', {
    status: 'IN_PROGRESS',
  })
  assert.equal(response.status, 400)
})

test('customers cannot resolve a ticket, even when they own it', async () => {
  const { result } = await createTicket()
  await call(`/api/tickets/${result.ticket.id}/assign`, users.admin, 'PATCH', {
    assignedAgentId: users.agent.id,
  })
  const response = await call(`/api/tickets/${result.ticket.id}/status`, users.customer, 'PATCH', {
    status: 'RESOLVED',
    note: 'Customer-provided resolution',
  })
  assert.equal(response.status, 403)
})

test('customers cannot create internal notes and never see agent internal notes', async () => {
  const { result } = await createTicket()
  await call(`/api/tickets/${result.ticket.id}/assign`, users.admin, 'PATCH', {
    assignedAgentId: users.agent.id,
  })

  const rejected = await call(`/api/tickets/${result.ticket.id}/comments`, users.customer, 'POST', {
    body: 'Trying to mark this private.',
    isInternal: true,
  })
  assert.equal(rejected.status, 403)

  const publicText = `Public reply ${runId}`
  const publicReply = await call(`/api/tickets/${result.ticket.id}/comments`, users.agent, 'POST', {
    body: publicText,
    isInternal: false,
  })
  assert.equal(publicReply.status, 201)

  const noteText = `Internal note ${runId}`
  const note = await call(`/api/tickets/${result.ticket.id}/comments`, users.agent, 'POST', {
    body: noteText,
    isInternal: true,
  })
  assert.equal(note.status, 201)
  const noteBody = await note.json()
  assert.ok(noteBody.comment.createdAt)
  assert.equal(noteBody.comment.author.fullName, users.agent.fullName)
  assert.equal('passwordHash' in noteBody.comment.author, false)

  const details = await call(`/api/tickets/${result.ticket.id}`, users.customer)
  const body = await details.json()
  assert.equal(body.ticket.comments.some((comment) => comment.body === publicText), true)
  assert.equal(body.ticket.comments.some((comment) => comment.body === noteText), false)
})

test('ticket list filters and pagination are applied server-side', async () => {
  await createTicket(users.customer, { subject: 'Filterable network report' })
  await createTicket(users.customer, { subject: 'Another filterable report' })
  const response = await call(
    `/api/tickets?categoryId=${category.id}&status=OPEN&search=filterable&page=1&pageSize=1&sort=asc`,
    users.customer,
  )
  const body = await response.json()
  assert.equal(response.status, 200)
  assert.equal(body.tickets.length, 1)
  assert.equal(body.pagination.page, 1)
  assert.equal(body.pagination.pageSize, 1)
  assert.equal(body.pagination.total, 2)
  assert.equal(body.pagination.totalPages, 2)
})

test('ticket lists can sort by priority in either direction', async () => {
  const subjects = `Priority sort ${runId}`
  for (const priority of ['LOW', 'URGENT', 'MEDIUM']) {
    await createTicket(users.customer, { subject: subjects, priority })
  }

  const response = await call(
    `/api/tickets/my?search=${encodeURIComponent(subjects)}&sortBy=priority&sort=desc&pageSize=10`,
    users.customer,
  )
  const body = await response.json()
  assert.equal(response.status, 200)
  assert.deepEqual(body.tickets.map((ticket) => ticket.priority), ['URGENT', 'MEDIUM', 'LOW'])
})

test('only administrators can list active agents and see safe workload counts', async () => {
  const adminResponse = await call('/api/agents', users.admin)
  const adminBody = await adminResponse.json()
  assert.equal(adminResponse.status, 200)
  assert.ok(adminBody.agents.some((agent) => agent.id === users.agent.id))
  assert.ok(adminBody.agents.every((agent) => Number.isInteger(agent.activeTicketCount)))
  assert.equal('passwordHash' in adminBody.agents[0], false)

  const agentResponse = await call('/api/agents', users.agent)
  const customerResponse = await call('/api/agents', users.customer)
  assert.equal(agentResponse.status, 403)
  assert.equal(customerResponse.status, 403)
})

test('agent lists are limited to assigned tickets and admin can filter by agent', async () => {
  const { result } = await createTicket()
  await call(`/api/tickets/${result.ticket.id}/assign`, users.admin, 'PATCH', {
    assignedAgentId: users.agent.id,
  })

  const agentList = await call('/api/tickets/my', users.agent)
  const agentBody = await agentList.json()
  assert.ok(agentBody.tickets.some((ticket) => ticket.id === result.ticket.id))

  const customerFilter = await call(
    `/api/tickets?assignedAgentId=${users.agent.id}`,
    users.customer,
  )
  assert.equal(customerFilter.status, 403)

  const adminFilter = await call(
    `/api/tickets?assignedAgentId=${users.agent.id}`,
    users.admin,
  )
  assert.equal(adminFilter.status, 200)
  const adminBody = await adminFilter.json()
  assert.ok(adminBody.tickets.some((ticket) => ticket.id === result.ticket.id))
})

test('ticket history checks access and returns chronological safe actors', async () => {
  const { result } = await createTicket()
  const denied = await call(`/api/tickets/${result.ticket.id}/history`, users.otherCustomer)
  assert.equal(denied.status, 403)

  const response = await call(`/api/tickets/${result.ticket.id}/history`, users.customer)
  const body = await response.json()
  assert.equal(response.status, 200)
  assert.equal(body.history[0].action, 'TICKET_CREATED')
  assert.equal(body.history[0].actor.fullName, users.customer.fullName)
  assert.equal('passwordHash' in body.history[0].actor, false)
})

test('concurrent agent claims assign the ticket once and return a conflict to the loser', async () => {
  const { result } = await createTicket()
  const path = `/api/tickets/${result.ticket.id}/claim`
  const responses = await Promise.all([
    call(path, users.agent, 'PATCH'),
    call(path, users.otherAgent, 'PATCH'),
  ])
  const statuses = responses.map(({ status }) => status).sort()
  assert.deepEqual(statuses, [200, 409])

  const successfulResponse = responses.find(({ status }) => status === 200)
  const winningAgentId = (await successfulResponse.json()).ticket.assignedAgent.id
  const [assignments, notifications] = await Promise.all([
    prisma.ticketHistory.count({
      where: { ticketId: result.ticket.id, action: 'ASSIGNED' },
    }),
    prisma.notification.findMany({
      where: { ticketId: result.ticket.id, type: 'TICKET_ASSIGNED' },
      select: { userId: true },
    }),
  ])
  assert.equal(assignments, 1)
  assert.deepEqual(
    notifications.map(({ userId }) => userId).sort(),
    [users.customer.id, winningAgentId].sort(),
  )
})

test('concurrent administrator assignments cannot overwrite one another', async () => {
  const { result } = await createTicket()
  const path = `/api/tickets/${result.ticket.id}/assign`
  const responses = await Promise.all([
    call(path, users.admin, 'PATCH', { assignedAgentId: users.agent.id }),
    call(path, users.admin, 'PATCH', { assignedAgentId: users.otherAgent.id }),
  ])
  assert.deepEqual(
    responses.map(({ status }) => status).sort(),
    [200, 409],
  )

  assert.equal(
    await prisma.ticketHistory.count({
      where: { ticketId: result.ticket.id, action: 'ASSIGNED' },
    }),
    1,
  )
})
