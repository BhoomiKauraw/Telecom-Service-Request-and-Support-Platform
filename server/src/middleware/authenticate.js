import jwt from 'jsonwebtoken'
import { prisma } from '../config/prisma.js'
import {
  authCookieName,
  createHttpError,
  getJwtSecret,
  toSafeUser,
} from '../utils/auth.js'

function sendUnauthorized(response) {
  return response.status(401).json({
    status: 'error',
    message: 'Authentication required or session is invalid',
  })
}

export async function authenticate(request, response, next) {
  const token = request.cookies?.[authCookieName]
  if (!token) return sendUnauthorized(response)

  let secret
  try {
    secret = getJwtSecret()
  } catch (error) {
    return next(error)
  }

  let payload
  try {
    payload = jwt.verify(token, secret, { algorithms: ['HS256'] })
  } catch {
    return sendUnauthorized(response)
  }

  if (typeof payload !== 'object' || typeof payload.sub !== 'string') {
    return sendUnauthorized(response)
  }

  const user = await prisma.user.findUnique({
    where: { id: payload.sub },
    select: {
      id: true,
      fullName: true,
      email: true,
      phone: true,
      role: true,
      isActive: true,
    },
  })

  if (!user?.isActive) return sendUnauthorized(response)

  request.user = toSafeUser(user)
  return next()
}