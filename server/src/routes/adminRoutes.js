import { Router } from 'express'
import {
  createAgentController,
  createCategoryController,
  getAgentController,
  getUserController,
  analyticsController,
  agentPerformanceReportController,
  listAgentsController,
  listCategoriesAdminController,
  listUsersController,
  setAgentStatusController,
  setUserStatusController,
  slaOverviewController,
  slaReportController,
  listSlaPoliciesController,
  ticketReportController,
  updateSlaPolicyController,
  updateCategoryController,
} from '../controllers/adminController.js'
import { authenticate } from '../middleware/authenticate.js'
import { authorize } from '../middleware/authorize.js'
import { validateRequestOrigin } from '../middleware/validateRequestOrigin.js'

const router = Router()

router.use(validateRequestOrigin, authenticate, authorize('ADMIN'))

router.get('/users', listUsersController)
router.get('/users/:id', getUserController)
router.patch('/users/:id/status', setUserStatusController)

router.get('/agents', listAgentsController)
router.post('/agents', createAgentController)
router.get('/agents/:id', getAgentController)
router.patch('/agents/:id/status', setAgentStatusController)

router.get('/categories', listCategoriesAdminController)
router.post('/categories', createCategoryController)
router.patch('/categories/:id', updateCategoryController)

router.get('/sla/overview', slaOverviewController)
router.get('/sla/policies', listSlaPoliciesController)
router.put('/sla/policies/:priority', updateSlaPolicyController)

router.get('/analytics', analyticsController)
router.get('/reports/tickets.csv', ticketReportController)
router.get('/reports/agents.csv', agentPerformanceReportController)
router.get('/reports/sla.csv', slaReportController)

export default router
