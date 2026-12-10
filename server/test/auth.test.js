import assert from 'node:assert/strict'
import { randomBytes, randomUUID } from 'node:crypto'
import { after, before, test } from 'node:test'
import bcrypt from 'bcrypt'
import cookieParser from 'cookie-parser'
import express from 'express'
import jwt from 'jsonwebtoken'

process.env.JWT_SECRET = randomBytes(32).toString('hex')
process.env.JWT_EXPIRES_IN = '15m'
process.env.NODE_ENV = 'production'

const [
  { default: app },
  { createAuthRateLimit },
  { prisma },
  { authCookieName },
  { authenticate },
  { authorize },
] =
  await Promise.all([
    import('../src/app.js'),
    import('../src/routes/authRoutes.js'),
    import('../src/config/prisma.js'),
    import('../src/utils/auth.js'),
    import('../src/middleware/authenticate.js'),
    import('../src/middleware/authorize.js'),
  ])

const runId = randomUUID()
const customerEmail = `phase3-${runId}@example.test`
const inactiveEmail = `phase3-inactive-${runId}@example.test`
const clientOrigin = 'http://localhost:5173'
let server
let policyServer
let baseUrl
let policyUrl

const policyApp = express()
policyApp.use(cookieParser())
policyApp.get('/admin', authenticate, authorize('ADMIN'), (_request, response) => {
  response.sendStatus(204)
})
policyApp.get(
  '/support',
  authenticate,
  authorize('AGENT', 'ADMIN'),
  (_request, response) => response.sendStatus(204),
)

function listen(application) {
  return new Promise((resolve, reject) => {
    const listener = application.listen(0)
    listener.once('listening', () => resolve(listener))
    listener.once('error', reject)
  })
}

function cookieFrom(response) {
  const setCookie = response.headers.getSetCookie()[0]
  assert.ok(setCookie)
  return setCookie.split(';')[0]
}

async function post(path, body, origin = clientOrigin) {
  return fetch(`${baseUrl}${path}`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      ...(origin ? { origin } : {}),
    },
    body: JSON.stringify(body),
  })
}

before(async () => {
  await prisma.$queryRaw`SELECT 1`
  server = await listen(app)
  policyServer = await listen(policyApp)
  baseUrl = `http://127.0.0.1:${server.address().port}/api/auth`
  policyUrl = `http://127.0.0.1:${policyServer.address().port}`
})

after(async () => {
  for (const listener of [server, policyServer]) {
    if (listener) {
      listener.closeAllConnections()
      await new Promise((resolve) => listener.close(resolve))
    }
  }

  await prisma.user.deleteMany({
    where: { email: { in: [customerEmail, inactiveEmail] } },
  })
  await prisma.$disconnect()
})

test('registration normalizes inputs, ignores public role, and returns a safe profile', async () => {
  const response = await post('/register', {
    fullName: '  Phase Three Customer  ',
    email: `  ${customerEmail.toUpperCase()}  `,
    password: 'phase3-password-123',
    phone: '  +1 555 0100  ',
    role: 'ADMIN',
  })

  assert.equal(response.status, 201)
  assert.equal(response.headers.get('access-control-allow-origin'), clientOrigin)
  assert.equal(response.headers.get('access-control-allow-credentials'), 'true')

  const result = await response.json()
  assert.equal(result.user.fullName, 'Phase Three Customer')
  assert.equal(result.user.email, customerEmail)
  assert.equal(result.user.phone, '+1 555 0100')
  assert.equal(result.user.role, 'CUSTOMER')
  assert.equal('passwordHash' in result.user, false)
})

test('registration stores a bcrypt hash and does not create duplicates', async () => {
  const savedUser = await prisma.user.findUnique({
    where: { email: customerEmail },
    select: { passwordHash: true },
  })
  assert.ok(savedUser.passwordHash !== 'phase3-password-123')
  assert.equal(await bcrypt.compare('phase3-password-123', savedUser.passwordHash), true)

  const duplicate = await post('/register', {
    fullName: 'Another Customer',
    email: customerEmail,
    password: 'another-password-123',
  })
  assert.equal(duplicate.status, 409)
})

test('registration rejects malformed email and short passwords', async () => {
  const badEmail = await post('/register', {
    fullName: 'Invalid Email',
    email: 'not-an-email',
    password: 'phase3-password-123',
  })
  const shortPassword = await post('/register', {
    fullName: 'Short Password',
    email: `short-${runId}@example.test`,
    password: 'short',
  })

  assert.equal(badEmail.status, 400)
  assert.equal(shortPassword.status, 400)
})

test('registration rejects a disallowed browser origin', async () => {
  const response = await post(
    '/register',
    {
      fullName: 'Cross Origin',
      email: `cross-origin-${runId}@example.test`,
      password: 'phase3-password-123',
    },
    'https://attacker.example',
  )

  assert.equal(response.status, 403)
})

test('login sets a protected cookie and returns no token', async () => {
  const response = await post('/login', {
    email: ` ${customerEmail.toUpperCase()} `,
    password: 'phase3-password-123',
  })
  const body = await response.json()
  const setCookie = response.headers.getSetCookie()[0]

  assert.equal(response.status, 200)
  assert.equal(body.user.email, customerEmail)
  assert.equal('token' in body, false)
  assert.equal('passwordHash' in body.user, false)
  assert.match(setCookie, /HttpOnly/i)
  assert.match(setCookie, /SameSite=Lax/i)
  assert.match(setCookie, /Path=\/api;/i)
  assert.match(setCookie, /Secure/i)
})

test('login rejects an incorrect password with a generic error', async () => {
  const response = await post('/login', {
    email: customerEmail,
    password: 'incorrect-password',
  })
  const body = await response.json()

  assert.equal(response.status, 401)
  assert.equal(body.message, 'Invalid email or password')
})

test('login rejects a deactivated account', async () => {
  await prisma.user.create({
    data: {
      fullName: 'Inactive Customer',
      email: inactiveEmail,
      passwordHash: await bcrypt.hash('phase3-password-123', 12),
      role: 'CUSTOMER',
      isActive: false,
    },
  })

  const response = await post('/login', {
    email: inactiveEmail,
    password: 'phase3-password-123',
  })
  assert.equal(response.status, 403)
})

test('current-user endpoint rejects missing, invalid, and expired cookies', async () => {
  const missing = await fetch(`${baseUrl}/me`)
  const invalid = await fetch(`${baseUrl}/me`, {
    headers: { cookie: `${authCookieName}=invalid-token` },
  })
  const expiredToken = jwt.sign({}, process.env.JWT_SECRET, {
    algorithm: 'HS256',
    subject: '00000000-0000-4000-8000-000000000000',
    expiresIn: -1,
  })
  const expired = await fetch(`${baseUrl}/me`, {
    headers: { cookie: `${authCookieName}=${expiredToken}` },
  })

  assert.equal(missing.status, 401)
  assert.equal(invalid.status, 401)
  assert.equal(expired.status, 401)
})

test('authenticated profile uses the current database role and excludes secrets', async () => {
  const loginResponse = await post('/login', {
    email: customerEmail,
    password: 'phase3-password-123',
  })
  const cookie = cookieFrom(loginResponse)

  await prisma.user.update({
    where: { email: customerEmail },
    data: { role: 'AGENT' },
  })

  const response = await fetch(`${baseUrl}/me`, { headers: { cookie } })
  const body = await response.json()

  assert.equal(response.status, 200)
  assert.equal(body.user.role, 'AGENT')
  assert.equal('passwordHash' in body.user, false)
})

test('authorization enforces current database roles', async () => {
  const loginResponse = await post('/login', {
    email: customerEmail,
    password: 'phase3-password-123',
  })
  const cookie = cookieFrom(loginResponse)

  const agentDenied = await fetch(`${policyUrl}/admin`, { headers: { cookie } })
  const agentAllowed = await fetch(`${policyUrl}/support`, { headers: { cookie } })
  assert.equal(agentDenied.status, 403)
  assert.equal(agentAllowed.status, 204)

  await prisma.user.update({
    where: { email: customerEmail },
    data: { role: 'ADMIN' },
  })
  const adminAllowed = await fetch(`${policyUrl}/admin`, { headers: { cookie } })
  assert.equal(adminAllowed.status, 204)
})

test('logout clears the cookie and the browser session no longer authenticates', async () => {
  const loginResponse = await post('/login', {
    email: customerEmail,
    password: 'phase3-password-123',
  })
  const cookie = cookieFrom(loginResponse)
  const logoutResponse = await fetch(`${baseUrl}/logout`, {
    method: 'POST',
    headers: { origin: clientOrigin, cookie },
  })
  const clearCookie = logoutResponse.headers.getSetCookie()[0]

  assert.equal(logoutResponse.status, 200)
  assert.match(clearCookie, /Expires=Thu, 01 Jan 1970/i)
  assert.match(clearCookie, /Path=\/api;/i)

  const afterLogout = await fetch(`${baseUrl}/me`)
  assert.equal(afterLogout.status, 401)
})

test('authentication rate limiting is bypassed in development', async () => {
  const previousEnvironment = process.env.NODE_ENV
  const rateLimitApp = express()
  rateLimitApp.post('/login', createAuthRateLimit(), (_request, response) => {
    response.sendStatus(204)
  })
  const rateLimitServer = await listen(rateLimitApp)
  const rateLimitUrl = `http://127.0.0.1:${rateLimitServer.address().port}/login`

  process.env.NODE_ENV = 'development'
  try {
    for (let attempt = 0; attempt < 12; attempt += 1) {
      const response = await fetch(rateLimitUrl, { method: 'POST' })
      assert.equal(response.status, 204)
    }
  } finally {
    process.env.NODE_ENV = previousEnvironment
    rateLimitServer.closeAllConnections()
    await new Promise((resolve) => rateLimitServer.close(resolve))
  }
})

test('authentication rate limiting remains enabled in production', async () => {
  const previousEnvironment = process.env.NODE_ENV
  const rateLimitApp = express()
  rateLimitApp.post('/login', createAuthRateLimit(), (_request, response) => {
    response.sendStatus(204)
  })
  const rateLimitServer = await listen(rateLimitApp)
  const rateLimitUrl = `http://127.0.0.1:${rateLimitServer.address().port}/login`

  process.env.NODE_ENV = 'production'
  try {
    for (let attempt = 0; attempt < 10; attempt += 1) {
      const response = await fetch(rateLimitUrl, { method: 'POST' })
      assert.equal(response.status, 204)
    }
    const limited = await fetch(rateLimitUrl, { method: 'POST' })
    assert.equal(limited.status, 429)
  } finally {
    process.env.NODE_ENV = previousEnvironment
    rateLimitServer.closeAllConnections()
    await new Promise((resolve) => rateLimitServer.close(resolve))
  }
})