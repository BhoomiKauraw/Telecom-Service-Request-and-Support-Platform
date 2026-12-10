import { env } from '../config/env.js'

export const authCookieName = 'telecom_support_session'

export function createHttpError(statusCode, message) {
  const error = new Error(message)
  error.statusCode = statusCode
  return error
}

export function getJwtSecret() {
  if (!env.jwtSecret || env.jwtSecret.length < 32) {
    throw createHttpError(503, 'Authentication is not configured')
  }

  return env.jwtSecret
}

export function getAuthCookieOptions() {
  return {
    httpOnly: true,
    secure: env.nodeEnv === 'production',
    sameSite: 'lax',
    path: '/api/auth',
  }
}

export function toSafeUser(user) {
  return {
    id: user.id,
    fullName: user.fullName,
    email: user.email,
    phone: user.phone,
    role: user.role,
  }
}