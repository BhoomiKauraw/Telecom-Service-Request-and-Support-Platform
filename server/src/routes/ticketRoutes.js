import { Router } from 'express'
import {
  addTicketCommentController,
  assignTicketController,
  claimTicketController,
  changeTicketStatusController,
  createTicketController,
  getTicketController,
  getTicketHistoryController,
  listTicketsController,
} from '../controllers/ticketController.js'
import { authenticate } from '../middleware/authenticate.js'
import { authorize } from '../middleware/authorize.js'
import { validateRequestOrigin } from '../middleware/validateRequestOrigin.js'

const router = Router()

router.use(validateRequestOrigin)
router.use(authenticate)
router.post('/', authorize('CUSTOMER'), createTicketController)
router.get('/', listTicketsController)
router.get('/my', listTicketsController)
router.get('/:id/history', getTicketHistoryController)
router.get('/:id', getTicketController)
router.patch('/:id/claim', authorize('AGENT'), claimTicketController)
router.patch('/:id/assign', authorize('ADMIN'), assignTicketController)
router.patch('/:id/status', changeTicketStatusController)
router.post('/:id/comments', addTicketCommentController)

export default router
