import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import Navbar from '../components/Navbar.jsx'
import { useNotificationCenter } from '../context/useNotificationCenter.js'
import { api } from '../services/api.js'

const dateFormatter = new Intl.DateTimeFormat(undefined, {
  dateStyle: 'medium',
})

const statusNames = {
  OPEN: 'Open',
  ASSIGNED: 'Assigned',
  IN_PROGRESS: 'In progress',
  RESOLVED: 'Resolved',
  CLOSED: 'Closed',
}

async function fetchDashboardData() {
  const statusQueries = ['OPEN', 'ASSIGNED', 'IN_PROGRESS', 'RESOLVED', 'CLOSED'].map(
    (status) => api.tickets.listMine(new URLSearchParams({ status, pageSize: '1' }).toString()),
  )
  const [all, open, assigned, inProgress, resolved, closed, recent] = await Promise.all([
    api.tickets.listMine('pageSize=1'),
    ...statusQueries,
    api.tickets.listMine('pageSize=5'),
  ])
  return {
    total: all.pagination.total,
    open: open.pagination.total + assigned.pagination.total,
    inProgress: inProgress.pagination.total,
    resolved: resolved.pagination.total + closed.pagination.total,
    recent: recent.tickets,
  }
}

function StatusBadge({ status }) {
  return <span className={`status-badge status-${status.toLowerCase()}`}>{statusNames[status] || status}</span>
}

function PriorityBadge({ priority }) {
  return <span className={`priority-badge priority-${priority.toLowerCase()}`}>{priority}</span>
}

function DashboardPage() {
  const { lastTicketUpdate } = useNotificationCenter()
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)

  const loadDashboard = useCallback(async () => {
    setError('')
    setLoading(true)
    try {
      setData(await fetchDashboardData())
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    let active = true
    fetchDashboardData()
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
  }, [lastTicketUpdate])

  return (
    <div className="site-shell min-h-screen">
      <Navbar />
      <main className="app-main">
        <section className="dashboard-heading">
          <div>
            <p className="eyebrow">Your support overview</p>
            <h1>Good to see you.</h1>
            <p>Keep track of your requests and get help when you need it.</p>
          </div>
          <Link className="button-primary" to="/tickets/new">
            <span aria-hidden="true">+</span> New support request
          </Link>
        </section>

        {error && (
          <div className="page-alert" role="alert">
            <span>{error}</span>
            <button type="button" className="text-button" onClick={loadDashboard}>Try again</button>
          </div>
        )}

        {loading ? (
          <div className="loading-panel" aria-live="polite">Loading your support requests...</div>
        ) : data ? (
          <>
            <section className="metric-grid" aria-label="Ticket totals">
              <article className="metric-card"><span>All requests</span><strong>{data.total}</strong><small>Across your account</small></article>
              <article className="metric-card"><span>Open</span><strong>{data.open}</strong><small>Awaiting or assigned</small></article>
              <article className="metric-card"><span>In progress</span><strong>{data.inProgress}</strong><small>Being worked on</small></article>
              <article className="metric-card"><span>Resolved</span><strong>{data.resolved}</strong><small>Resolved or closed</small></article>
            </section>

            <section className="ticket-list-section" aria-labelledby="recent-title">
              <div className="section-title-row">
                <div>
                  <p className="eyebrow">Stay in the loop</p>
                  <h2 id="recent-title">Recent requests</h2>
                </div>
                <span className="quiet-label">{data.total} total</span>
              </div>

              {data.recent.length === 0 ? (
                <div className="empty-panel">
                  <span className="empty-mark" aria-hidden="true">+</span>
                  <h3>Your support history starts here</h3>
                  <p>Send us a request and we’ll keep its progress in one place.</p>
                  <Link className="button-primary" to="/tickets/new">Create a request</Link>
                </div>
              ) : (
                <div className="ticket-table">
                  {data.recent.map((ticket) => (
                    <Link className="ticket-row" to={`/tickets/${ticket.id}`} key={ticket.id}>
                      <span className="ticket-row-main">
                        <span className="ticket-number">{ticket.ticketNumber}</span>
                        <strong>{ticket.subject}</strong>
                        <small>{ticket.category.name} · {dateFormatter.format(new Date(ticket.createdAt))}</small>
                      </span>
                      <span className="ticket-row-badges">
                        <StatusBadge status={ticket.status} />
                        <PriorityBadge priority={ticket.priority} />
                      </span>
                      <span className="ticket-row-arrow" aria-hidden="true">→</span>
                    </Link>
                  ))}
                </div>
              )}
            </section>
          </>
        ) : null}
      </main>
      <footer className="site-footer">
        <span className="footer-brand">Telecom Support</span>
        <span>Service requests, made simpler.</span>
      </footer>
    </div>
  )
}

export default DashboardPage
