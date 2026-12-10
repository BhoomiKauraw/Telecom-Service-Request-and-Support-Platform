import { useContext } from 'react'
import { NotificationContext } from './notificationContext.js'

export function useNotificationCenter() {
  const context = useContext(NotificationContext)
  if (!context) throw new Error('useNotificationCenter must be used within NotificationProvider')
  return context
}
