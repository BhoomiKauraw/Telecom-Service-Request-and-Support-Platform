import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../context/useAuth.js'
import { useNotificationCenter } from '../context/useNotificationCenter.js'

const dateFormatter = new Intl.DateTimeFormat(undefined, {
  dateStyle: 'medium',
  timeStyle: 'short',
})

function NotificationCenter() {
  const { user } = useAuth()
  const {
    connected,
    error,
    loadMore,
    loading,
    markAllRead,
    markRead,
    notifications,
    pagination,
    refreshNotifications,
    unreadCount,
  } = useNotificationCenter()
  const navigate = useNavigate()
  const rootRef = useRef(null)
  const [open, setOpen] = useState(false)
  const [actionError, setActionError] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!open) return undefined
    const closeOnOutsideClick = (event) => {
      if (!rootRef.current?.contains(event.target)) setOpen(false)
    }
    const closeOnEscape = (event) => {
      if (event.key === 'Escape') setOpen(false)
    }
    document.addEventListener('pointerdown', closeOnOutsideClick)
    document.addEventListener('keydown', closeOnEscape)
    return () => {
      document.removeEventListener('pointerdown', closeOnOutsideClick)
      document.removeEventListener('keydown', closeOnEscape)
    }
  }, [open])

  async function handleRead(id) {
    setActionError('')
    setBusy(true)
    try {
      await markRead(id)
    } catch (requestError) {
      setActionError(requestError.message)
    } finally {
      setBusy(false)
    }
  }

  async function handleMarkAllRead() {
    setActionError('')
    setBusy(true)
    try {
      await markAllRead()
    } catch (requestError) {
      setActionError(requestError.message)
    } finally {
      setBusy(false)
    }
  }

  async function handleOpenNotification(notification) {
    setActionError('')
    if (!notification.isRead) {
      setBusy(true)
      try {
        await markRead(notification.id)
      } catch (requestError) {
        setActionError(requestError.message)
        setBusy(false)
        return
      }
      setBusy(false)
    }
    setOpen(false)
    if (notification.ticketId) {
      navigate(
        user.role === 'CUSTOMER'
          ? `/tickets/${notification.ticketId}`
          : `/staff/tickets/${notification.ticketId}`,
      )
    }
  }

  async function handleLoadMore() {
    setActionError('')
    setBusy(true)
    try {
      await loadMore()
    } catch (requestError) {
      setActionError(requestError.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="notification-center" ref={rootRef}>
      <button
        className="notification-bell"
        type="button"
        aria-label={`Notifications${unreadCount ? `, ${unreadCount} unread` : ''}`}
        aria-expanded={open}
        aria-controls="notification-panel"
        onClick={() => setOpen((current) => !current)}
      >
        <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path d="M18 9a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        {unreadCount > 0 && (
          <span className="notification-count" aria-hidden="true">
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
      </button>
      {open && (
        <section
          className="notification-panel"
          id="notification-panel"
          aria-label="Notifications"
        >
          <header className="notification-panel-header">
            <div>
              <strong>Notifications</strong>
              <small>{connected ? 'Live updates connected' : 'Reconnecting to live updates…'}</small>
            </div>
            <button
              className="text-button"
              type="button"
              onClick={handleMarkAllRead}
              disabled={busy || unreadCount === 0}
            >
              Mark all read
            </button>
          </header>
          {(error || actionError) && (
            <div className="notification-error" role="alert">
              <span>{actionError || error}</span>
              {!actionError && (
                <button className="text-button" type="button" onClick={refreshNotifications}>
                  Retry
                </button>
              )}
            </div>
          )}
          {loading ? (
            <p className="notification-state" aria-live="polite">Loading notifications…</p>
          ) : notifications.length === 0 ? (
            <p className="notification-state">You’re all caught up.</p>
          ) : (
            <>
              <ul className="notification-list">
                {notifications.map((notification) => (
                  <li
                    className={`notification-item${notification.isRead ? '' : ' notification-unread'}`}
                    key={notification.id}
                  >
                    <button
                      className="notification-open"
                      type="button"
                      onClick={() => handleOpenNotification(notification)}
                    >
                      <span className="notification-item-heading">
                        <strong>{notification.title}</strong>
                        {!notification.isRead && <span className="notification-unread-dot" />}
                      </span>
                      <span>{notification.message}</span>
                      <time dateTime={notification.createdAt}>
                        {dateFormatter.format(new Date(notification.createdAt))}
                      </time>
                    </button>
                    {!notification.isRead && (
                      <button
                        className="notification-mark-read"
                        type="button"
                        aria-label={`Mark "${notification.title}" as read`}
                        onClick={() => handleRead(notification.id)}
                        disabled={busy}
                      >
                        Mark read
                      </button>
                    )}
                  </li>
                ))}
              </ul>
              {pagination && pagination.page < pagination.totalPages && (
                <button
                  className="notification-load-more"
                  type="button"
                  onClick={handleLoadMore}
                  disabled={busy}
                >
                  {busy ? 'Loading…' : 'Load more'}
                </button>
              )}
            </>
          )}
        </section>
      )}
    </div>
  )
}

export default NotificationCenter
