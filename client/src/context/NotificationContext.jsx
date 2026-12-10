import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { io } from 'socket.io-client'
import { useAuth } from './useAuth.js'
import { NotificationContext } from './notificationContext.js'
import { api } from '../services/api.js'

const pageSize = 20
const configuredApiUrl = import.meta.env.VITE_API_BASE_URL || '/api'
const socketUrl = import.meta.env.PROD
  ? window.location.origin
  : import.meta.env.VITE_SOCKET_URL || new URL(configuredApiUrl, window.location.origin).origin

const emptyState = {
  userId: null,
  notifications: [],
  unreadCount: 0,
  pagination: null,
  loading: false,
  error: '',
  connected: false,
  lastTicketUpdate: null,
}

function stateForUser(current, userId) {
  return current.userId === userId ? current : { ...emptyState, userId }
}

export function NotificationProvider({ children }) {
  const { user } = useAuth()
  const [state, setState] = useState(emptyState)
  const socketRef = useRef(null)
  const seenNotificationIdsRef = useRef(new Set())
  const seenTicketEventIdsRef = useRef(new Set())
  const activeUserIdRef = useRef(null)

  const refreshNotifications = useCallback(async () => {
    if (!user?.id) return
    const userId = user.id
    setState((current) => ({
      ...stateForUser(current, userId),
      userId,
      loading: true,
      error: '',
    }))
    try {
      const result = await api.notifications.list({ page: 1, pageSize })
      result.notifications.forEach((notification) =>
        seenNotificationIdsRef.current.add(notification.id),
      )
      setState((current) => ({
        ...stateForUser(current, userId),
        userId,
        notifications: result.notifications,
        unreadCount: result.unreadCount,
        pagination: result.pagination,
        loading: false,
        error: '',
      }))
    } catch (requestError) {
      setState((current) => ({
        ...(current.userId === userId ? current : emptyState),
        userId,
        loading: false,
        error: requestError.message,
      }))
    }
  }, [user?.id])

  useEffect(() => {
    if (!user?.id) {
      socketRef.current?.disconnect()
      socketRef.current = null
      activeUserIdRef.current = null
      return undefined
    }

    let active = true
    let synchronization
    const userId = user.id
    if (activeUserIdRef.current !== userId) {
      seenNotificationIdsRef.current = new Set()
      seenTicketEventIdsRef.current = new Set()
      activeUserIdRef.current = userId
    }
    const socket = io(socketUrl, {
      autoConnect: false,
      withCredentials: true,
      path: '/api/socket.io',
    })
    socketRef.current = socket

    const synchronize = () => {
      if (synchronization) return synchronization
      synchronization = refreshNotifications().finally(() => {
        synchronization = null
      })
      return synchronization
    }

    socket.on('connect', () => {
      if (active) {
        setState((current) => ({ ...stateForUser(current, userId), connected: true }))
      }
      void synchronize()
    })
    socket.on('disconnect', () => {
      if (active) {
        setState((current) => ({ ...stateForUser(current, userId), connected: false }))
      }
    })
    socket.on('connect_error', (connectionError) => {
      if (active) {
        setState((current) => ({ ...stateForUser(current, userId), connected: false }))
      }
      if (connectionError.message === 'Authentication required') {
        window.dispatchEvent(new CustomEvent('support:unauthorized'))
      }
    })
    socket.on('notification:new', (notification) => {
      if (!active) return
      if (seenNotificationIdsRef.current.has(notification.id)) return
      seenNotificationIdsRef.current.add(notification.id)
      if (seenNotificationIdsRef.current.size > 500) {
        seenNotificationIdsRef.current.delete(seenNotificationIdsRef.current.values().next().value)
      }
      setState((current) => {
        const currentUserState = stateForUser(current, userId)
        const notifications = currentUserState.notifications
        return {
          ...currentUserState,
          notifications: [notification, ...notifications].slice(0, pageSize),
          unreadCount: currentUserState.unreadCount + (notification.isRead ? 0 : 1),
          pagination: currentUserState.pagination
            ? {
                ...currentUserState.pagination,
                total: currentUserState.pagination.total + 1,
                totalPages: Math.ceil((currentUserState.pagination.total + 1) / pageSize),
              }
            : currentUserState.pagination,
        }
      })
    })
    socket.on('notification:read', ({ id, readAt, unreadCount }) => {
      if (!active) return
      setState((current) => {
        const currentUserState = stateForUser(current, userId)
        return {
          ...currentUserState,
          notifications: currentUserState.notifications.map((item) =>
            item.id === id ? { ...item, isRead: true, readAt } : item,
          ),
          unreadCount,
        }
      })
    })
    socket.on('notification:read-all', ({ readAt, unreadCount }) => {
      if (!active) return
      setState((current) => {
        const currentUserState = stateForUser(current, userId)
        return {
          ...currentUserState,
          notifications: currentUserState.notifications.map((item) => ({
            ...item,
            isRead: true,
            readAt,
          })),
          unreadCount,
        }
      })
    })
    socket.on('ticket:update', (update) => {
      if (!active) return
      if (seenTicketEventIdsRef.current.has(update.eventId)) return
      seenTicketEventIdsRef.current.add(update.eventId)
      if (seenTicketEventIdsRef.current.size > 500) {
        seenTicketEventIdsRef.current.delete(seenTicketEventIdsRef.current.values().next().value)
      }
      setState((current) => {
        return { ...stateForUser(current, userId), lastTicketUpdate: update }
      })
    })

    socket.connect()
    void synchronize()

    return () => {
      active = false
      socket.disconnect()
      if (socketRef.current === socket) socketRef.current = null
    }
  }, [refreshNotifications, user?.id])

  const markRead = useCallback(async (id) => {
    const userId = user?.id
    const { notification } = await api.notifications.markRead(id)
    setState((current) => {
      if (current.userId !== userId) return current
      const wasUnread = current.notifications.some((item) => item.id === id && !item.isRead)
      return {
        ...current,
        notifications: current.notifications.map((item) =>
          item.id === id ? notification : item,
        ),
        unreadCount: Math.max(0, current.unreadCount - (wasUnread ? 1 : 0)),
      }
    })
    return notification
  }, [user?.id])

  const markAllRead = useCallback(async () => {
    const userId = user?.id
    const result = await api.notifications.markAllRead()
    setState((current) => {
      if (current.userId !== userId) return current
      return {
        ...current,
        notifications: current.notifications.map((item) => ({
          ...item,
          isRead: true,
          readAt: result.readAt,
        })),
        unreadCount: 0,
      }
    })
  }, [user?.id])

  const loadMore = useCallback(async () => {
    const current = state.userId === user?.id ? state : emptyState
    if (!user?.id || !current.pagination || current.pagination.page >= current.pagination.totalPages) {
      return
    }
    const nextPage = current.pagination.page + 1
    const result = await api.notifications.list({ page: nextPage, pageSize })
    setState((previous) => {
      const existing = previous.userId === user.id ? previous.notifications : []
      const existingIds = new Set(existing.map((item) => item.id))
      return {
        ...previous,
        userId: user.id,
        notifications: [...existing, ...result.notifications.filter((item) => !existingIds.has(item.id))],
        unreadCount: result.unreadCount,
        pagination: result.pagination,
      }
    })
  }, [state, user])

  const current = state.userId === user?.id ? state : emptyState
  const value = useMemo(
    () => ({
      ...current,
      loading: Boolean(user?.id) && (current.loading || current.userId !== user.id),
      markRead,
      markAllRead,
      loadMore,
      refreshNotifications,
    }),
    [current, loadMore, markAllRead, markRead, refreshNotifications, user?.id],
  )

  return <NotificationContext.Provider value={value}>{children}</NotificationContext.Provider>
}

