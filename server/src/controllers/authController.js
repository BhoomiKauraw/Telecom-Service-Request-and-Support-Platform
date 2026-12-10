import bcrypt from 'bcrypt'
import jwt from 'jsonwebtoken'
import { z } from 'zod'
import { env } from '../config/env.js'
import { prisma } from '../config/prisma.js'
import {
  authCookieName,
  createHttpError,
  getAuthCookieOptions,
  getJwtSecret,
  toSafeUser,
} from '../utils/auth.js'

const passwordSchema = z
  .string()
  .min(8, 'Password must be at least 8 characters long')
  .refine((password) => Buffer.byteLength(password, 'utf8') <= 72, {
    message: 'Password must be no more than 72 bytes',
  })

const registrationSchema = z.object({
  fullName: z.string().trim().min(1).max(120),
  email: z.string().trim().toLowerCase().email().max(320),
  password: passwordSchema,
  phone: z.string().trim().max(32).optional(),
})

const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email().max(320),
  password: z.string().min(1),
})

function sendValidationError(response, error) {
  return response.status(400).json({
    status: 'error',
    message: 'Request validation failed',
    errors: error.issues.map(({ path, message }) => ({ path, message })),
  })
}

export async function register(request, response) {
  const parsed = registrationSchema.safeParse(request.body)
  if (!parsed.success) return sendValidationError(response, parsed.error)

  const { fullName, email, password, phone } = parsed.data
  const existingUser = await prisma.user.findUnique({
    where: { email },
    select: { id: true },
  })

  if (existingUser) {
    throw createHttpError(409, 'An account with this email already exists')
  }

  const passwordHash = await bcrypt.hash(password, 12)

  try {
    const user = await prisma.user.create({
      data: {
        fullName,
        email,
        passwordHash,
        phone: phone || null,
        role: 'CUSTOMER',
      },
      select: {
        id: true,
        fullName: true,
        email: true,
        phone: true,
        role: true,
        createdAt: true,
      },
    })

    return response.status(201).json({
      status: 'success',
      user: toSafeUser(user),
    })
  } catch (error) {
    if (error.code === 'P2002') {
      throw createHttpError(409, 'An account with this email already exists')
    }
    throw error
  }
}

export async function login(request, response) {
  const parsed = loginSchema.safeParse(request.body)
  if (!parsed.success) return sendValidationError(response, parsed.error)

  const { email, password } = parsed.data
  const user = await prisma.user.findUnique({ where: { email } })

  if (!user || !(await bcrypt.compare(password, user.passwordHash))) {
    throw createHttpError(401, 'Invalid email or password')
  }

  if (!user.isActive) {
    throw createHttpError(403, 'This account is deactivated')
  }

  const token = jwt.sign({}, getJwtSecret(), {
    algorithm: 'HS256',
    subject: user.id,
    expiresIn: env.jwtExpiresIn,
  })
  const { exp } = jwt.decode(token)
  const cookieOptions = getAuthCookieOptions()

  response.cookie(authCookieName, token, {
    ...cookieOptions,
    maxAge: exp * 1000 - Date.now(),
  })

  return response.json({
    status: 'success',
    user: toSafeUser(user),
  })
}

export function logout(_request, response) {
  response.clearCookie(authCookieName, getAuthCookieOptions())
  return response.json({ status: 'success', message: 'Logged out successfully' })
}

export function getCurrentUser(request, response) {
  return response.json({ status: 'success', user: request.user })
}