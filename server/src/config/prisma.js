import 'dotenv/config'
import { PrismaPg } from '@prisma/adapter-pg'
import { PrismaClient } from '../generated/prisma/client.ts'

const localDatabaseUrl =
  'postgresql://telecom_user:telecom_local_password@localhost:5432/telecom_support?schema=public'
const connectionString =
  process.env.DATABASE_URL ??
  (process.env.NODE_ENV === 'production' ? undefined : localDatabaseUrl)

if (!connectionString) {
  throw new Error('DATABASE_URL must be set in production.')
}

const globalForPrisma = globalThis
const adapter = new PrismaPg({
  connectionString,
  ssl: { rejectUnauthorized: false },
})

export const prisma =
  globalForPrisma.prisma ?? new PrismaClient({ adapter })

if (process.env.NODE_ENV !== 'production') {
  globalForPrisma.prisma = prisma
}