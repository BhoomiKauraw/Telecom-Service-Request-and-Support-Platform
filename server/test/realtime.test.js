import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { randomBytes, randomUUID } from 'node:crypto'
import { after, before, test } from 'node:test'
import jwt from 'jsonwebtoken'
import { io as createClient } from 'socket.io-client'

process.env.JWT_SECRET = randomBytes(32).toString('hex')
process.env.JWT_EXPIRES_IN = '15m'

const [
  { default: app },
  { prisma },
  { authCookieName },
  { env },
  { attachSocketServer, closeSocketServer },
  { publishTicketUpdate },
] = await Promise.all([
  import('../src/app.js'),
  import('../src/config/prisma.js'),
  import('../src/utils/auth.js'),
  import('../src/config/env.js'),
  import('../src/realtime/socketServer.js'),
  import('../src/services/notificationService.js'),
])

const runId = randomUUID()
const users = {}
let category
let httpServer
let socketServer
let baseUrl

function sessionToken(user, options = {}) {
  return jwt.sign({}, process.env.JWT_SECRET, {
    algorithm: 'HS256',
    subject: user.id,
    expiresIn: '5m',
    ...options,
  })
}

function sessionCookie(user) {
  return `${authCookieName}=${sessionToken(user)}`
}

async function call(path, user, method = 'GET', body) {
  return fetch(`${baseUrl}${path}`, {
    method,
    headers: {
      ...(user ? { cookie: sessionCookie(user) } : {}),
      ...(body ? { 'content-type': 'application/json' } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  })
}

function waitForSocketEvent(socket, event, timeoutMs = 3000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.off(event, handleEvent)
      reject(new Error(`Timed out waiting for socket event "${event}"`))
    }, timeoutMs)
    const handleEvent = (payload) => {
      clearTimeout(timer)
      resolve(payload)
    }
    socket.once(event, handleEvent)
  })
}

function expectNoSocketEvent(socket, event, timeoutMs = 150) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.off(event, handleEvent)
      resolve()
    }, timeoutMs)
    const handleEvent = () => {
      clearTimeout(timer)
      reject(new Error(`Unexpected socket event "${event}"`))
    }
    socket.once(event, handleEvent)
  })
}

function connectSocket(token) {
  const socket = createClient(baseUrl, {
    autoConnect: false,
    path: '/api/socket.io',
    reconnection: false,
    timeout: 3000,
    extraHeaders: {
      origin: env.clientUrl,
      ...(token ? { cookie: `${authCookieName}=${token}` } : {}),
    },
  })

  const connected = new Promise((resolve) => {
    const timer = setTimeout(() => resolve({ socket, error: new Error('Socket connection timed out') }), 4000)
    socket.once('connect', () => {
      clearTimeout(timer)
      resolve({ socket, error: null })
    })
    socket.once('connect_error', (error) => {
      clearTimeout(timer)
      resolve({ socket, error })
    })
  })
  socket.connect()
  return connected
}

function listen(server) {
  return new Promise((resolve, reject) => {
    server.once('listening', resolve)
    server.once('error', reject)
    server.listen(0, '127.0.0.1')
  })
}

before(async () => {
  await prisma.$queryRaw`SELECT 1`
  for (const [key, role, isActive] of [
    ['customer', 'CUSTOMER', true],
    ['otherCustomer', 'CUSTOMER', true],
    ['agent', 'AGENT', true],
    ['admin', 'ADMIN', true],
    ['inactive', 'AGENT', false],
  ]) {
    users[key] = await prisma.user.create({
      data: {
        fullName: `Realtime Test ${key}`,
        email: `realtime-${key}-${runId}@example.test`,
        passwordHash: 'test-only-hash',
        role,
        isActive,
      },
      select: { id: true, fullName: true, email: true, role: true, isActive: true },
    })
  }
  category = await prisma.category.create({
    data: { name: `Realtime Test ${runId}`, description: 'Socket integration test category' },
    select: { id: true },
  })
  httpServer = createServer(app)
  socketServer = attachSocketServer(httpServer)
  await listen(httpServer)
  baseUrl = `http://127.0.0.1:${httpServer.address().port}`
})

after(async () => {
  if (socketServer) {
    for (const socket of socketServer.sockets.sockets.values()) socket.disconnect(true)
    await closeSocketServer()
  }
  if (category) {
    const tickets = await prisma.ticket.findMany({
      where: { categoryId: category.id },
      select: { id: true },
    })
    const ticketIds = tickets.map(({ id }) => id)
    if (ticketIds.length) {
      await prisma.ticketSla.deleteMany({ where: { ticketId: { in: ticketIds } } })
      await prisma.comment.deleteMany({ where: { ticketId: { in: ticketIds } } })
      await prisma.ticketHistory.deleteMany({ where: { ticketId: { in: ticketIds } } })
      await prisma.notification.deleteMany({ where: { ticketId: { in: ticketIds } } })
      await prisma.ticket.deleteMany({ where: { id: { in: ticketIds } } })
    }
  }
  const userIds = Object.values(users).map(({ id }) => id)
  if (userIds.length) {
    await prisma.notification.deleteMany({ where: { userId: { in: userIds } } })
  }
  if (category) await prisma.category.delete({ where: { id: category.id } })
  if (userIds.length) await prisma.user.deleteMany({ where: { id: { in: userIds } } })
  await prisma.$disconnect()
})

test('Socket.IO rejects missing, invalid, expired, and inactive sessions', async () => {
  const attempts = [
    await connectSocket(null),
    await connectSocket('invalid.jwt.token'),
    await connectSocket(sessionToken(users.customer, { expiresIn: '-1s' })),
    await connectSocket(sessionToken(users.inactive)),
  ]
  for (const { socket, error } of attempts) {
    assert.ok(error)
    assert.equal(socket.connected, false)
    socket.disconnect()
  }
})

test('authenticated sockets join only their private user room', async () => {
  const customer = await connectSocket(sessionToken(users.customer))
  const otherCustomer = await connectSocket(sessionToken(users.otherCustomer))
  assert.equal(customer.error, null)
  assert.equal(otherCustomer.error, null)

  const serverSocket = socketServer.sockets.sockets.get(customer.socket.id)
  assert.deepEqual(serverSocket.data.user, { id: users.customer.id, role: 'CUSTOMER' })
  assert.ok(serverSocket.rooms.has(`user:${users.customer.id}`))
  assert.equal(serverSocket.rooms.size, 2)

  const customerEvent = expectNoSocketEvent(customer.socket, 'ticket:update')
  const otherEvent = waitForSocketEvent(otherCustomer.socket, 'ticket:update')
  customer.socket.emit('subscribe:user', { userId: users.otherCustomer.id })
  publishTicketUpdate([users.otherCustomer.id], randomUUID(), 'assigned')
  const received = await otherEvent
  await customerEvent
  assert.equal(received.updateType, 'assigned')

  customer.socket.disconnect()
  otherCustomer.socket.disconnect()
})

test('notification APIs paginate and enforce ownership and read state', async () => {
  const ownUnread = await prisma.notification.create({
    data: {
      userId: users.customer.id,
      type: 'SYSTEM',
      title: 'First test notice',
      message: 'A private notification.',
    },
  })
  await prisma.notification.create({
    data: {
      userId: users.customer.id,
      type: 'SYSTEM',
      title: 'Second test notice',
      message: 'Another private notification.',
    },
  })
  const otherUnread = await prisma.notification.create({
    data: {
      userId: users.otherCustomer.id,
      type: 'SYSTEM',
      title: 'Other user notice',
      message: 'This must not be visible.',
    },
  })

  const unauthorized = await call('/api/notifications')
  assert.equal(unauthorized.status, 401)

  const firstPage = await call('/api/notifications?page=1&pageSize=1&unread=true', users.customer)
  const firstPageBody = await firstPage.json()
  assert.equal(firstPage.status, 200)
  assert.equal(firstPageBody.notifications.length, 1)
  assert.equal(firstPageBody.pagination.total, 2)
  assert.equal(firstPageBody.unreadCount, 2)
  assert.equal('userId' in firstPageBody.notifications[0], false)

  const otherUserReadAttempt = await call(
    `/api/notifications/${otherUnread.id}/read`,
    users.customer,
    'PATCH',
  )
  assert.equal(otherUserReadAttempt.status, 404)

  const ownRead = await call(`/api/notifications/${ownUnread.id}/read`, users.customer, 'PATCH')
  const ownReadBody = await ownRead.json()
  assert.equal(ownRead.status, 200)
  assert.equal(ownReadBody.notification.isRead, true)
  assert.ok(ownReadBody.notification.readAt)
  const unreadCount = await call('/api/notifications/unread-count', users.customer)
  assert.equal((await unreadCount.json()).count, 1)

  const allRead = await call('/api/notifications/read-all', users.customer, 'PATCH')
  assert.equal((await allRead.json()).updated, 1)
  const finalCount = await call('/api/notifications/unread-count', users.customer)
  assert.equal((await finalCount.json()).count, 0)

  const otherList = await call('/api/notifications', users.customer)
  assert.equal(
    (await otherList.json()).notifications.some(({ id }) => id === otherUnread.id),
    false,
  )
  const invalidQuery = await call('/api/notifications?userId=ignored', users.customer)
  assert.equal(invalidQuery.status, 400)
})

test('ticket notifications persist transactionally and publish only after commit', async () => {
  const customerSocket = await connectSocket(sessionToken(users.customer))
  const adminSocket = await connectSocket(sessionToken(users.admin))
  assert.equal(customerSocket.error, null)
  assert.equal(adminSocket.error, null)

  const customerNotification = waitForSocketEvent(customerSocket.socket, 'notification:new')
  const adminNotification = waitForSocketEvent(adminSocket.socket, 'notification:new')
  const customerUpdate = waitForSocketEvent(customerSocket.socket, 'ticket:update')
  const response = await call('/api/tickets', users.customer, 'POST', {
    subject: 'Realtime test network issue',
    description: 'Created to verify post-commit events.',
    categoryId: category.id,
    priority: 'HIGH',
  })
  const body = await response.json()
  assert.equal(response.status, 201)
  const ticketId = body.ticket.id

  const [customerNotice, adminNotice, update] = await Promise.all([
    customerNotification,
    adminNotification,
    customerUpdate,
  ])
  const persistedTicket = await prisma.ticket.findUnique({ where: { id: ticketId } })
  const persistedNotice = await prisma.notification.findUnique({
    where: { id: customerNotice.id },
  })
  assert.ok(persistedTicket)
  assert.ok(persistedNotice)
  assert.equal(customerNotice.type, 'TICKET_CREATED')
  assert.equal(adminNotice.type, 'TICKET_CREATED')
  assert.deepEqual(Object.keys(update).sort(), ['eventId', 'ticketId', 'updateType'])
  assert.equal(update.ticketId, ticketId)
  assert.equal(update.updateType, 'created')
  assert.equal('description' in customerNotice, false)

  const before = await prisma.notification.count({ where: { ticketId } })
  const failedNotificationEvent = expectNoSocketEvent(customerSocket.socket, 'notification:new')
  const failedTicketEvent = expectNoSocketEvent(customerSocket.socket, 'ticket:update')
  const failed = await call('/api/tickets', users.customer, 'POST', {
    subject: 'Invalid category should roll back',
    description: 'This request must not emit.',
    categoryId: randomUUID(),
  })
  assert.equal(failed.status, 400)
  assert.equal(await prisma.notification.count({ where: { ticketId } }), before)
  await Promise.all([failedNotificationEvent, failedTicketEvent])

  const agentSocket = await connectSocket(sessionToken(users.agent))
  assert.equal(agentSocket.error, null)
  const assignedCustomerNotice = waitForSocketEvent(customerSocket.socket, 'notification:new')
  const assignedAgentNotice = waitForSocketEvent(agentSocket.socket, 'notification:new')
  const assignment = await call(`/api/tickets/${ticketId}/assign`, users.admin, 'PATCH', {
    assignedAgentId: users.agent.id,
  })
  assert.equal(assignment.status, 200)
  assert.equal((await assignedCustomerNotice).type, 'TICKET_ASSIGNED')
  assert.equal((await assignedAgentNotice).type, 'TICKET_ASSIGNED')

  await call(`/api/tickets/${ticketId}/assign`, users.admin, 'PATCH', {
    assignedAgentId: users.agent.id,
  })
  assert.equal(
    await prisma.notification.count({
      where: { ticketId, userId: users.agent.id, type: 'TICKET_ASSIGNED' },
    }),
    1,
  )

  const customerNoticeCount = await prisma.notification.count({
    where: { ticketId, userId: users.customer.id },
  })
  const internalUpdate = expectNoSocketEvent(customerSocket.socket, 'ticket:update')
  const internalComment = await call(`/api/tickets/${ticketId}/comments`, users.agent, 'POST', {
    body: 'Private staff note; never send this to the customer.',
    isInternal: true,
  })
  assert.equal(internalComment.status, 201)
  await internalUpdate
  assert.equal(
    await prisma.notification.count({ where: { ticketId, userId: users.customer.id } }),
    customerNoticeCount,
  )
  const customerDetails = await call(`/api/tickets/${ticketId}`, users.customer)
  const detailsBody = await customerDetails.json()
  assert.equal(
    detailsBody.ticket.comments.some((comment) => comment.body.includes('Private staff note')),
    false,
  )

  const publicNotice = waitForSocketEvent(customerSocket.socket, 'notification:new')
  const publicUpdate = waitForSocketEvent(customerSocket.socket, 'ticket:update')
  const publicComment = await call(`/api/tickets/${ticketId}/comments`, users.agent, 'POST', {
    body: 'Your public network update is ready.',
    isInternal: false,
  })
  assert.equal(publicComment.status, 201)
  const [customerReply, publicTicketUpdate] = await Promise.all([publicNotice, publicUpdate])
  assert.equal(customerReply.type, 'TICKET_COMMENT')
  assert.equal(customerReply.message.includes('public network update'), false)
  assert.equal(publicTicketUpdate.updateType, 'public_comment')
  assert.equal('body' in publicTicketUpdate, false)

  const statusNotice = waitForSocketEvent(customerSocket.socket, 'notification:new')
  await call(`/api/tickets/${ticketId}/status`, users.agent, 'PATCH', { status: 'IN_PROGRESS' })
  assert.equal((await statusNotice).type, 'TICKET_STATUS_CHANGED')

  const resolutionNotice = waitForSocketEvent(customerSocket.socket, 'notification:new')
  const resolutionUpdate = waitForSocketEvent(customerSocket.socket, 'ticket:update')
  const resolved = await call(`/api/tickets/${ticketId}/status`, users.agent, 'PATCH', {
    status: 'RESOLVED',
    note: 'Service restored after network maintenance.',
  })
  assert.equal(resolved.status, 200)
  assert.equal((await resolutionNotice).type, 'TICKET_RESOLVED')
  assert.equal((await resolutionUpdate).updateType, 'resolved')

  customerSocket.socket.disconnect()
  const reconnected = await connectSocket(sessionToken(users.customer))
  assert.equal(reconnected.error, null)
  const notificationHistory = await call('/api/notifications?unread=true', users.customer)
  const historyBody = await notificationHistory.json()
  assert.ok(historyBody.notifications.some((item) => item.ticketId === ticketId))

  const availableCustomerNotice = waitForSocketEvent(reconnected.socket, 'notification:new')
  const availableAdminNotice = waitForSocketEvent(adminSocket.socket, 'notification:new')
  const availableTicketUpdate = waitForSocketEvent(reconnected.socket, 'ticket:update')
  const availableAgentUpdate = waitForSocketEvent(agentSocket.socket, 'ticket:update')
  const availableTicket = await call('/api/tickets', users.customer, 'POST', {
    subject: 'Realtime test ticket ready to claim',
    description: 'Created to verify the agent claim notifications.',
    categoryId: category.id,
  })
  const availableBody = await availableTicket.json()
  assert.equal(availableTicket.status, 201)
  await Promise.all([
    availableCustomerNotice,
    availableAdminNotice,
    availableTicketUpdate,
    availableAgentUpdate,
  ])

  const customerClaimNotice = waitForSocketEvent(reconnected.socket, 'notification:new')
  const agentClaimNotice = waitForSocketEvent(agentSocket.socket, 'notification:new')
  const customerClaimUpdate = waitForSocketEvent(reconnected.socket, 'ticket:update')
  const adminClaimUpdate = waitForSocketEvent(adminSocket.socket, 'ticket:update')
  const agentClaimUpdate = waitForSocketEvent(agentSocket.socket, 'ticket:update')
  const claimResponse = await call(
    `/api/tickets/${availableBody.ticket.id}/claim`,
    users.agent,
    'PATCH',
  )
  const claimBody = await claimResponse.json()
  assert.equal(claimResponse.status, 200)
  assert.equal(claimBody.ticket.status, 'ASSIGNED')
  const [customerClaim, agentClaim, customerUpdateEvent, adminUpdateEvent, agentUpdateEvent] =
    await Promise.all([
      customerClaimNotice,
      agentClaimNotice,
      customerClaimUpdate,
      adminClaimUpdate,
      agentClaimUpdate,
    ])
  assert.equal(customerClaim.type, 'TICKET_ASSIGNED')
  assert.equal(agentClaim.type, 'TICKET_ASSIGNED')
  for (const event of [customerUpdateEvent, adminUpdateEvent, agentUpdateEvent]) {
    assert.equal(event.ticketId, availableBody.ticket.id)
    assert.equal(event.updateType, 'assigned')
  }
  assert.equal(
    await prisma.notification.count({
      where: {
        ticketId: availableBody.ticket.id,
        type: 'TICKET_ASSIGNED',
        userId: { in: [users.customer.id, users.agent.id] },
      },
    }),
    2,
  )

  reconnected.socket.disconnect()
  adminSocket.socket.disconnect()
  agentSocket.socket.disconnect()
})
