import bcrypt from 'bcrypt'
import { prisma } from '../src/config/prisma.js'

const accounts = [
  {
    email: 'admin@gmail.com',
    fullName: 'Telecom Support Admin',
    role: 'ADMIN',
    passwordVariable: 'INITIAL_ADMIN_PASSWORD',
  },
  {
    email: 'staff@gmail.com',
    fullName: 'Telecom Support Staff',
    role: 'AGENT',
    passwordVariable: 'INITIAL_STAFF_PASSWORD',
  },
]

function assertAccountMatches(account, user) {
  if (!user || user.role !== account.role || !user.isActive) {
    throw new Error(
      `Bootstrap account ${account.email} must exist with role ${account.role} and active status.`,
    )
  }
}

async function ensureAccount(account) {
  const existing = await prisma.user.findUnique({
    where: { email: account.email },
    select: { id: true, role: true, isActive: true },
  })

  if (existing) {
    assertAccountMatches(account, existing)
    return
  }

  const password = process.env[account.passwordVariable]
  if (!password) {
    throw new Error(`Missing required environment variable ${account.passwordVariable}.`)
  }
  if (password.length < 8 || Buffer.byteLength(password, 'utf8') > 72) {
    throw new Error(`${account.passwordVariable} must be at least 8 characters and at most 72 bytes.`)
  }

  const passwordHash = await bcrypt.hash(password, 12)
  const user = await prisma.user.create({
    data: {
      email: account.email,
      fullName: account.fullName,
      passwordHash,
      role: account.role,
      isActive: true,
    },
    select: { id: true, role: true, isActive: true },
  })
  assertAccountMatches(account, user)
}

try {
  for (const account of accounts) await ensureAccount(account)

  const users = await prisma.user.findMany({
    where: { email: { in: accounts.map(({ email }) => email) } },
    select: { email: true, role: true, isActive: true },
  })
  for (const account of accounts) {
    assertAccountMatches(account, users.find(({ email }) => email === account.email))
  }

  console.log('Verified initial administrator and agent accounts are present and active.')
} finally {
  await prisma.$disconnect()
}
