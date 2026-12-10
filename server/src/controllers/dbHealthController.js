import { prisma } from '../config/prisma.js'

export async function getDatabaseHealth(_request, response) {
  try {
    await prisma.$queryRaw`SELECT 1`
    response.json({
      status: 'ok',
      message: 'Database connection is healthy',
      timestamp: new Date().toISOString(),
    })
  } catch {
    response.status(503).json({
      status: 'error',
      message: 'Database connection is unavailable',
      timestamp: new Date().toISOString(),
    })
  }
}