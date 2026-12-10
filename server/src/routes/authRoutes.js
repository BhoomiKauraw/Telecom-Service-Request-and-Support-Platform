import { Router } from 'express'
import rateLimit from 'express-rate-limit'
import {
  getCurrentUser,
  login,
  logout,
  register,
} from '../controllers/authController.js'
import { authenticate } from '../middleware/authenticate.js'
import { validateRequestOrigin } from '../middleware/validateRequestOrigin.js'

const router = Router()

export function createAuthRateLimit() {
  return rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 10,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    skip: () => process.env.NODE_ENV === 'development',
    handler: (_request, response) => {
      response.status(429).json({
        status: 'error',
        message: 'Too many authentication attempts. Try again later.',
      })
    },
  })
}

const authRateLimit = createAuthRateLimit()

router.use(validateRequestOrigin)
router.post('/register', authRateLimit, register)
router.post('/login', authRateLimit, login)
router.post('/logout', authenticate, logout)
router.get('/me', authenticate, getCurrentUser)

export default router