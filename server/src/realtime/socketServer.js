import jwt from 'jsonwebtoken'
import { Server } from 'socket.io'
import { env } from '../config/env.js'
import { prisma } from '../config/prisma.js'
import { authCookieName, getJwtSecret } from '../utils/auth.js'

let io

function getCookieValue(header, name) {
  for (const part of (header || '').split(';')) {
    const separator = part.indexOf('=')
    if (separator < 0) continue
    if (part.slice(0, separator).trim() === name) {
      return part.slice(separator + 1).trim()
    }
  }
  return null
}

function authenticationError() {
  return new Error('Authentication required')
}

export function userRoom(userId) {
  return `user:${userId}`
}

export function attachSocketServer(httpServer) {
  if (io) throw new Error('Socket.IO server is already attached')

  io = new Server(httpServer, {
    path: '/api/socket.io',
    cors: {
      origin: env.clientUrl,
      credentials: true,
      methods: ['GET', 'POST'],
    },
    allowRequest(request, callback) {
      const origin = request.headers.origin
      callback(null, !origin || origin === env.clientUrl)
    },
  })

  io.use(async (socket, next) => {
    const token = getCookieValue(socket.request.headers.cookie, authCookieName)
    if (!token) return next(authenticationError())

    let payload
    try {
      payload = jwt.verify(token, getJwtSecret(), { algorithms: ['HS256'] })
    } catch {
      return next(authenticationError())
    }
    if (
      typeof payload !== 'object' ||
      typeof payload.sub !== 'string' ||
      typeof payload.exp !== 'number' ||
      payload.exp <= Math.floor(Date.now() / 1000)
    ) {
      return next(authenticationError())
    }

    let user
    try {
      user = await prisma.user.findUnique({
        where: { id: payload.sub },
        select: { id: true, role: true, isActive: true },
      })
    } catch {
      return next(new Error('Authentication service unavailable'))
    }
    if (!user?.isActive) return next(authenticationError())

    socket.data.user = { id: user.id, role: user.role }
    socket.data.expiresAt = payload.exp * 1000
    return next()
  })

  io.on('connection', (socket) => {
    socket.join(userRoom(socket.data.user.id))
    const expiryTimer = setTimeout(
      () => socket.disconnect(true),
      Math.max(0, socket.data.expiresAt - Date.now()),
    )
    expiryTimer.unref()
    socket.once('disconnect', () => clearTimeout(expiryTimer))
  })

  return io
}

export function emitToUser(userId, event, payload) {
  io?.to(userRoom(userId)).emit(event, payload)
}

export function closeSocketServer() {
  if (!io) return Promise.resolve()
  const current = io
  io = undefined
  return new Promise((resolve) => current.close(resolve))
}
