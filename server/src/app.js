import cors from 'cors'
import cookieParser from 'cookie-parser'
import express from 'express'
import { env } from './config/env.js'
import { errorHandler } from './middleware/errorHandler.js'
import { notFound } from './middleware/notFound.js'
import authRoutes from './routes/authRoutes.js'
import healthRoutes from './routes/healthRoutes.js'

const app = express()

app.use(cors({ origin: env.clientUrl, credentials: true }))
app.use(cookieParser())
app.use(express.json({ limit: '16kb' }))
app.use('/api', healthRoutes)
app.use('/api/auth', authRoutes)
app.use(notFound)
app.use(errorHandler)

export default app