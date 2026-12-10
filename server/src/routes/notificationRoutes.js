import { Router } from 'express'
import {
  listNotificationsController,
  markAllNotificationsReadController,
  markNotificationReadController,
  unreadNotificationCountController,
} from '../controllers/notificationController.js'
import { authenticate } from '../middleware/authenticate.js'
import { validateRequestOrigin } from '../middleware/validateRequestOrigin.js'

const router = Router()

router.use(validateRequestOrigin, authenticate)
router.get('/', listNotificationsController)
router.get('/unread-count', unreadNotificationCountController)
router.patch('/read-all', markAllNotificationsReadController)
router.patch('/:id/read', markNotificationReadController)

export default router
