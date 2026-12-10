import { Router } from 'express'
import { listAgents } from '../controllers/agentController.js'
import { authenticate } from '../middleware/authenticate.js'
import { authorize } from '../middleware/authorize.js'

const router = Router()

router.get('/', authenticate, authorize('ADMIN'), listAgents)

export default router
