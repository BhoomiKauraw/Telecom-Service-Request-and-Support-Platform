import cors from 'cors'
import cookieParser from 'cookie-parser'
import express from 'express'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { env } from './config/env.js'
import { errorHandler } from './middleware/errorHandler.js'
import { notFound } from './middleware/notFound.js'
import adminRoutes from './routes/adminRoutes.js'
import agentRoutes from './routes/agentRoutes.js'
import authRoutes from './routes/authRoutes.js'
import categoryRoutes from './routes/categoryRoutes.js'
import healthRoutes from './routes/healthRoutes.js'
import notificationRoutes from './routes/notificationRoutes.js'
import ticketRoutes from './routes/ticketRoutes.js'

const app = express()
app.set('trust proxy', 1);
const clientDistPath = resolve(fileURLToPath(new URL('../../client/dist', import.meta.url)))
const clientIndexPath = resolve(clientDistPath, 'index.html')

app.use(cors({ origin: env.clientUrl, credentials: true }))
app.use(cookieParser())
app.use(express.json({ limit: '16kb' }))
app.use('/api', healthRoutes)
app.use('/api/auth', authRoutes)
app.use('/api/admin', adminRoutes)
app.use('/api/agents', agentRoutes)
app.use('/api/tickets', ticketRoutes)
app.use('/api/categories', categoryRoutes)
app.use('/api/notifications', notificationRoutes)
app.use('/api', notFound)

if (env.nodeEnv === 'production') {
  app.use(express.static(clientDistPath))
  app.use((request, response, next) => {
    if (
      request.method !== 'GET' ||
      request.path === '/api' ||
      request.path.startsWith('/api/') ||
      !request.accepts('html')
    ) {
      return next()
    }

    return response.sendFile(clientIndexPath, (error) => {
      if (error) next(error)
    })
  })
}

app.use(notFound)
app.use(errorHandler)

export default app