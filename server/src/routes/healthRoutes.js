import { Router } from 'express'
import { getDatabaseHealth } from '../controllers/dbHealthController.js'
import { getHealth } from '../controllers/healthController.js'

const router = Router()

router.get('/health', getHealth)
router.get('/health/db', getDatabaseHealth)

export default router