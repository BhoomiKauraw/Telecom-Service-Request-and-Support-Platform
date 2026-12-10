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
const extraCategoryIds = new Set()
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

async function createTicket(overrides = {}) {
  const response = await call('/api/tickets', users.customer, 'POST', {
    subject: 'Admin test ticket',
    description: 'Created for isolated administration API tests.',
    categoryId: category.id,
    ...overrides,
  })
  const result = await response.json()
  if (result.ticket?.id) ticketIds.add(result.ticket.id)
  return { response, result }
}

before(async () => {
  await prisma.$queryRaw`SELECT 1`
  for (const [key, role] of [
    ['customer', 'CUSTOMER'],
    ['agent', 'AGENT'],
    ['otherAgent', 'AGENT'],
    ['admin', 'ADMIN'],
  ]) {
    users[key] = await prisma.user.create({
      data: {
        fullName: `Admin Test ${key}`,
        email: `admin-test-${key}-${runId}@example.test`,
        passwordHash: 'test-only-hash',
        role,
      },
      select: { id: true, fullName: true, email: true, role: true, isActive: true },
    })
  }
  category = await prisma.category.create({
    data: { name: `Admin Test ${runId}`, description: 'Admin API test category' },
    select: { id: true, name: true, description: true },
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
  if (extraCategoryIds.size) {
    await prisma.category.deleteMany({ where: { id: { in: [...extraCategoryIds] } } })
  }
  if (category) await prisma.category.delete({ where: { id: category.id } })
  if (Object.keys(users).length) {
    await prisma.user.deleteMany({
      where: { id: { in: Object.values(users).map(({ id }) => id) } },
    })
  }
  await prisma.$disconnect()
})

test('admin user listing is scoped, paginated, searchable, and excludes password hashes', async () => {
  const denied = await call('/api/admin/users', users.agent)
  assert.equal(denied.status, 403)

  const response = await call(
    `/api/admin/users?role=AGENT&isActive=true&search=${encodeURIComponent(runId)}&pageSize=5`,
    users.admin,
  )
  const body = await response.json()
  assert.equal(response.status, 200)
  assert.deepEqual(body.users.map((user) => user.id).sort(), [users.agent.id, users.otherAgent.id].sort())
  assert.equal(body.pagination.pageSize, 5)
  assert.equal('passwordHash' in body.users[0], false)

  const selfDeactivation = await call(
    `/api/admin/users/${users.admin.id}/status`,
    users.admin,
    'PATCH',
    { isActive: false },
  )
  assert.equal(selfDeactivation.status, 400)
})

test('admin user detail includes paginated customer history without sensitive fields', async () => {
  const { result } = await createTicket()
  const response = await call(
    `/api/admin/users/${users.customer.id}?page=1&pageSize=10`,
    users.admin,
  )
  const body = await response.json()
  assert.equal(response.status, 200)
  assert.equal(body.user.id, users.customer.id)
  assert.equal('passwordHash' in body.user, false)
  assert.ok(body.tickets.some((ticket) => ticket.id === result.ticket.id))
})

test('only admins can provision active agents and status changes preserve role security', async () => {
  const input = {
    fullName: 'Provisioned Support Agent',
    email: `provisioned-${runId}@example.test`,
    password: 'Local-Agent-Initial-2026',
  }
  const denied = await call('/api/admin/agents', users.customer, 'POST', input)
  assert.equal(denied.status, 403)
  const invalid = await call('/api/admin/agents', users.admin, 'POST', { ...input, role: 'ADMIN' })
  assert.equal(invalid.status, 400)

  const response = await call('/api/admin/agents', users.admin, 'POST', input)
  const body = await response.json()
  assert.equal(response.status, 201)
  assert.equal(body.agent.role, 'AGENT')
  assert.equal(body.agent.isActive, true)
  assert.equal('passwordHash' in body.agent, false)
  users.provisionedAgent = body.agent

  const disabled = await call(
    `/api/admin/agents/${body.agent.id}/status`,
    users.admin,
    'PATCH',
    { isActive: false },
  )
  assert.equal(disabled.status, 200)
  const inactive = await call('/api/admin/agents?isActive=false', users.admin)
  assert.ok((await inactive.json()).agents.some((agent) => agent.id === body.agent.id))
  const active = await call(
    `/api/admin/agents/${body.agent.id}/status`,
    users.admin,
    'PATCH',
    { isActive: true },
  )
  assert.equal(active.status, 200)
})

test('inactive agents cannot receive assignments', async () => {
  const { result } = await createTicket()
  const disabled = await call(
    `/api/admin/agents/${users.agent.id}/status`,
    users.admin,
    'PATCH',
    { isActive: false },
  )
  assert.equal(disabled.status, 200)
  const assignment = await call(
    `/api/tickets/${result.ticket.id}/assign`,
    users.admin,
    'PATCH',
    { assignedAgentId: users.agent.id },
  )
  await prisma.user.update({ where: { id: users.agent.id }, data: { isActive: true } })
  assert.equal(assignment.status, 400)
})

test('category admin routes validate, paginate, and preserve referenced tickets', async () => {
  const denied = await call(
    '/api/admin/categories',
    users.agent,
    'POST',
    { name: `Managed ${runId}`, description: 'Restricted write' },
  )
  assert.equal(denied.status, 403)
  const created = await call('/api/admin/categories', users.admin, 'POST', {
    name: `Managed ${runId}`,
    description: 'A category used by an existing ticket.',
  })
  const body = await created.json()
  assert.equal(created.status, 201)
  extraCategoryIds.add(body.category.id)
  const { result } = await createTicket({ categoryId: body.category.id })

  const deactivated = await call(
    `/api/admin/categories/${body.category.id}`,
    users.admin,
    'PATCH',
    { isActive: false },
  )
  assert.equal(deactivated.status, 200)
  assert.equal((await deactivated.json()).category.isActive, false)
  const keptTicket = await prisma.ticket.findUnique({ where: { id: result.ticket.id } })
  assert.equal(keptTicket.categoryId, body.category.id)
  assert.equal((await call(`/api/admin/categories/${body.category.id}`, users.admin, 'DELETE')).status, 404)

  const duplicate = await call('/api/admin/categories', users.admin, 'POST', {
    name: category.name,
    description: 'Duplicate should conflict.',
  })
  assert.equal(duplicate.status, 409)
})

test('SLA snapshots honor policy, exclude internal notes, record public response, and survive policy changes', async () => {
  const policy = await prisma.slaPolicy.findUnique({ where: { priority: 'HIGH' } })
  const { result } = await createTicket({ priority: 'HIGH' })
  const initial = await prisma.ticketSla.findUnique({ where: { ticketId: result.ticket.id } })
  assert.equal(
    initial.firstResponseDueAt.getTime(),
    new Date(result.ticket.createdAt).getTime() + policy.firstResponseMinutes * 60_000,
  )
  assert.equal(
    initial.resolutionDueAt.getTime(),
    new Date(result.ticket.createdAt).getTime() + policy.resolutionMinutes * 60_000,
  )

  const assigned = await call(
    `/api/tickets/${result.ticket.id}/assign`,
    users.admin,
    'PATCH',
    { assignedAgentId: users.agent.id },
  )
  assert.equal(assigned.status, 200)
  const internal = await call(
    `/api/tickets/${result.ticket.id}/comments`,
    users.agent,
    'POST',
    { body: 'Private note, not a first response.', isInternal: true },
  )
  assert.equal(internal.status, 201)
  assert.equal(
    (await prisma.ticketSla.findUnique({ where: { ticketId: result.ticket.id } })).firstResponseAt,
    null,
  )
  const publicReply = await call(
    `/api/tickets/${result.ticket.id}/comments`,
    users.agent,
    'POST',
    { body: 'First public support response.', isInternal: false },
  )
  assert.equal(publicReply.status, 201)
  assert.ok(
    (await prisma.ticketSla.findUnique({ where: { ticketId: result.ticket.id } })).firstResponseAt,
  )

  try {
    const updatedPolicy = await call('/api/admin/sla/policies/HIGH', users.admin, 'PUT', {
      firstResponseMinutes: policy.firstResponseMinutes + 1,
      resolutionMinutes: policy.resolutionMinutes + 1,
    })
    assert.equal(updatedPolicy.status, 200)
    const unchanged = await prisma.ticketSla.findUnique({ where: { ticketId: result.ticket.id } })
    assert.equal(unchanged.firstResponseDueAt.getTime(), initial.firstResponseDueAt.getTime())
    assert.equal(unchanged.resolutionDueAt.getTime(), initial.resolutionDueAt.getTime())
  } finally {
    await prisma.slaPolicy.update({
      where: { priority: 'HIGH' },
      data: {
        firstResponseMinutes: policy.firstResponseMinutes,
        resolutionMinutes: policy.resolutionMinutes,
      },
    })
  }
})

test('resolved tickets leave the active breach queue while historical SLA results remain reportable', async () => {
  const { result } = await createTicket()
  await call(`/api/tickets/${result.ticket.id}/assign`, users.admin, 'PATCH', {
    assignedAgentId: users.agent.id,
  })
  const baselineResponse = await call('/api/admin/sla/overview', users.admin)
  const baseline = await baselineResponse.json()
  const past = new Date(Date.now() - 60_000)
  await prisma.ticketSla.update({
    where: { ticketId: result.ticket.id },
    data: { firstResponseDueAt: past, resolutionDueAt: past },
  })
  const overdueResponse = await call('/api/admin/sla/overview', users.admin)
  const overdue = await overdueResponse.json()
  assert.ok(overdue.responseBreached >= baseline.responseBreached + 1)
  assert.ok(overdue.resolutionBreached >= baseline.resolutionBreached + 1)

  await call(`/api/tickets/${result.ticket.id}/status`, users.agent, 'PATCH', { status: 'IN_PROGRESS' })
  const resolved = await call(`/api/tickets/${result.ticket.id}/status`, users.agent, 'PATCH', {
    status: 'RESOLVED',
    note: 'Resolved after the target deadlines.',
  })
  assert.equal(resolved.status, 200)
  const afterResponse = await call('/api/admin/sla/overview', users.admin)
  const after = await afterResponse.json()
  assert.equal(after.responseBreached, baseline.responseBreached)
  assert.equal(after.resolutionBreached, baseline.resolutionBreached)

  const reportResponse = await call('/api/admin/reports/sla.csv', users.admin)
  const report = await reportResponse.text()
  assert.equal(reportResponse.status, 200)
  assert.ok(report.includes(result.ticket.ticketNumber))
  assert.ok(report.includes('true'))
})

test('analytics and CSV exports use database data, enforce admin access, and escape formulas', async () => {
  const { result } = await createTicket({ subject: '=2+2' })
  const analyticsResponse = await call('/api/admin/analytics', users.admin)
  const analytics = await analyticsResponse.json()
  assert.equal(analyticsResponse.status, 200)
  assert.ok(analytics.totalTickets >= 1)
  assert.ok(Array.isArray(analytics.dailyTrend))
  assert.ok(Array.isArray(analytics.weeklyTrend))
  assert.ok(Array.isArray(analytics.agentWorkload))

  const denied = await call('/api/admin/reports/tickets.csv', users.agent)
  assert.equal(denied.status, 403)
  const ticketReportResponse = await call('/api/admin/reports/tickets.csv', users.admin)
  const ticketCsv = await ticketReportResponse.text()
  assert.equal(ticketReportResponse.status, 200)
  assert.match(ticketCsv, /"'=2\+2"/)
  assert.ok(ticketCsv.includes(result.ticket.ticketNumber))
  assert.equal(ticketCsv.includes(users.customer.email), false)
  assert.equal(ticketCsv.includes('passwordHash'), false)

  const agentReport = await call('/api/admin/reports/agents.csv', users.admin)
  assert.equal(agentReport.status, 200)
  assert.match(await agentReport.text(), /averageResolutionMinutes/)
})
