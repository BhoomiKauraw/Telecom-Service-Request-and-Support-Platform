import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../context/useAuth.js'
import { useNotificationCenter } from '../context/useNotificationCenter.js'
import { api } from '../services/api.js'

const statusNames = {
  OPEN: 'Open',
  ASSIGNED: 'Assigned',
  IN_PROGRESS: 'In progress',
  RESOLVED: 'Resolved',
  CLOSED: 'Closed',
}

const dateFormatter = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' })

async function loadOperationsData(isAdmin) {
  const count = async (filters = {}) => {
    const query = new URLSearchParams({ ...filters, pageSize: '1' }).toString()
    const result = await api.tickets.list(query)
    return result.pagination.total
  }
  const recentRequest = api.tickets.list('pageSize=5')
  const [total, open, assigned, inProgress, resolved, closed, high, urgent, recent, agents] =
    await Promise.all([
      count(),
      count({ status: 'OPEN' }),
      count({ status: 'ASSIGNED' }),
      count({ status: 'IN_PROGRESS' }),
      count({ status: 'RESOLVED' }),
      count({ status: 'CLOSED' }),
      count({ priority: 'HIGH' }),
      count({ priority: 'URGENT' }),
      recentRequest,
      isAdmin ? api.agents.list() : Promise.resolve({ agents: [] }),
    ])

  return {
    total,
    available: open,
    assigned,
    inProgress,
    resolved: resolved + closed,
    highUrgent: high + urgent,
    recent: recent.tickets,
    agents: agents.agents,
  }
}

function StaffDashboardPage() {
  const { user } = useAuth()
  const { lastTicketUpdate } = useNotificationCenter()
  const isAdmin = user.role === 'ADMIN'
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)

  const refresh = useCallback(async () => {
    setError('')
    setLoading(true)
    try {
      setData(await loadOperationsData(isAdmin))
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setLoading(false)
    }
  }, [isAdmin])

  useEffect(() => {
    let active = true
    loadOperationsData(isAdmin)
      .then((result) => {
        if (active) setData(result)
      })
      .catch((requestError) => {
        if (active) setError(requestError.message)
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [isAdmin, lastTicketUpdate])

  return (
    <main className="staff-page">
      <header className="staff-page-heading">
        <div>
          <p className="eyebrow">{isAdmin ? 'Service operations' : 'Your queue'}</p>
          <h1>{isAdmin ? 'Support overview' : 'Agent dashboard'}</h1>
          <p>{isAdmin ? 'Monitor incoming requests and agent workload.' : 'Review your assigned work and keep requests moving.'}</p>
        </div>
        <Link className="button-primary" to="/staff/tickets">Open ticket queue <span aria-hidden="true">→</span></Link>
      </header>

      {error && (
        <div className="page-alert" role="alert">
          <span>{error}</span>
          <button type="button" className="text-button" onClick={refresh}>Try again</button>
        </div>
      )}
      {loading ? (
        <div className="loading-panel" aria-live="polite">Loading ticket operations...</div>
      ) : data ? (
        <>
          <section className="metric-grid staff-metric-grid" aria-label="Ticket metrics">
            <article className="metric-card"><span>{isAdmin ? 'Tickets in queue' : 'Visible tickets'}</span><strong>{data.total}</strong><small>{isAdmin ? 'All customer requests' : 'Available or assigned to you'}</small></article>
            <article className="metric-card"><span>Available</span><strong>{data.available}</strong><small>Open and unassigned</small></article>
            <article className="metric-card"><span>Assigned</span><strong>{data.assigned}</strong><small>Claimed or routed to an agent</small></article>
            <article className="metric-card"><span>In progress</span><strong>{data.inProgress}</strong><small>Currently being handled</small></article>
            <article className="metric-card"><span>High / urgent</span><strong>{data.highUrgent}</strong><small>Priority attention</small></article>
            <article className="metric-card"><span>Resolved</span><strong>{data.resolved}</strong><small>Resolved or closed</small></article>
          </section>

          {isAdmin && (
            <section className="staff-section" aria-labelledby="workload-title">
              <div className="section-title-row">
                <div><p className="eyebrow">Team capacity</p><h2 id="workload-title">Agent workload</h2></div>
                <span className="quiet-label">{data.agents.length} active agents</span>
              </div>
              {data.agents.length === 0 ? (
                <div className="empty-panel staff-empty">
                  <h3>No active agents</h3>
                  <p>Active agent accounts will appear here.</p>
                </div>
              ) : (
                <div className="workload-grid">
                  {data.agents.map((agent) => (
                    <Link
                      className="workload-card"
                      to={`/staff/tickets?assignedAgentId=${agent.id}`}
                      key={agent.id}
                    >
                      <span className="workload-avatar" aria-hidden="true">{agent.fullName.slice(0, 1).toUpperCase()}</span>
                      <span className="workload-name"><strong>{agent.fullName}</strong><small>{agent.email}</small></span>
                      <span className="workload-count"><strong>{agent.activeTicketCount}</strong><small>active</small></span>
                    </Link>
                  ))}
                </div>
              )}
            </section>
          )}

          <section className="staff-section" aria-labelledby="staff-recent-title">
            <div className="section-title-row">
              <div><p className="eyebrow">Latest updates</p><h2 id="staff-recent-title">Recent tickets</h2></div>
              <Link className="text-button" to="/staff/tickets">View all tickets</Link>
            </div>
            {data.recent.length === 0 ? (
              <div className="empty-panel staff-empty">
                <h3>No tickets to show</h3>
                <p>{isAdmin ? 'New customer requests will appear here.' : 'Tickets assigned to you will appear here.'}</p>
              </div>
            ) : (
              <div className="staff-recent-list">
                {data.recent.map((ticket) => (
                  <Link className="staff-recent-row" to={`/staff/tickets/${ticket.id}`} key={ticket.id}>
                    <span className="staff-recent-primary">
                      <span className="ticket-number">{ticket.ticketNumber}</span>
                      <strong>{ticket.subject}</strong>
                      <small>{ticket.customer.fullName} · {ticket.category.name}</small>
                    </span>
                    <span className={`status-badge status-${ticket.status.toLowerCase()}`}>{statusNames[ticket.status]}</span>
                    <span className={`priority-badge priority-${ticket.priority.toLowerCase()}`}>{ticket.priority}</span>
                    <time>{dateFormatter.format(new Date(ticket.createdAt))}</time>
                  </Link>
                ))}
              </div>
            )}
          </section>
        </>
      ) : null}
    </main>
  )
}

export default StaffDashboardPage
