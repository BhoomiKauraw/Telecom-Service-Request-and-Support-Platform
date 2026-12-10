import { createServer } from 'node:http'
import app from './src/app.js'
import { env } from './src/config/env.js'
import { prisma } from './src/config/prisma.js'
import { attachSocketServer, closeSocketServer } from './src/realtime/socketServer.js'

const httpServer = createServer(app)
attachSocketServer(httpServer)

httpServer.listen(env.port, () => {
  console.log(`Telecom Support API listening on http://localhost:${env.port}`)
})

let shuttingDown = false

async function shutdown() {
  if (shuttingDown) return
  shuttingDown = true
  await closeSocketServer()
  await prisma.$disconnect()
}

process.once('SIGINT', shutdown)
process.once('SIGTERM', shutdown)