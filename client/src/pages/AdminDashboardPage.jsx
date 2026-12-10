import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { AdminFeedback, AdminPageHeading } from '../components/AdminShared.jsx'
import { useNotificationCenter } from '../context/useNotificationCenter.js'
import { api } from '../services/api.js'

const dateFormatter = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' })
const statusNames = {
  OPEN: 'Open',
  ASSIGNED: 'Assigned',
  IN_PROGRESS: 'In progress',
  RESOLVED: 'Resolved',
  CLOSED: 'Closed',
}

function defaultRange() {
  const to = new Date()
  const from = new Date(to.getTime() - 29 * 24 * 60 * 60 * 1000)
  return { from: from.toISOString().slice(0, 10), to: to.toISOString().slice(0, 10) }
}

function AdminDashboardPage() {
  const { lastTicketUpdate } = useNotificationCenter()
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let active = true
    const query = new URLSearchParams(defaultRange()).toString()
    Promise.all([
      api.admin.analytics(query),
      api.admin.sla.overview(),
      api.tickets.list('pageSize=6'),
    ])
      .then(([analytics, sla, recent]) => {
        if (active) setData({ analytics, sla, recent: recent.tickets })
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
    <main className="staff-page admin-page">
      <AdminPageHeading
        eyebrow="Service operations"
        title="Admin overview"
        description="A current view of support volume, service levels, and team activity."
      >
        <Link className="button-primary" to="/admin/analytics">Explore analytics <span aria-hidden="true">→</span></Link>
      </AdminPageHeading>

      <AdminFeedback error={error} />
      {loading ? (
        <div className="loading-panel" aria-live="polite">Loading administration overview...</div>
      ) : data ? (
        <>
          <section className="metric-grid staff-metric-grid admin-metrics" aria-label="Operational metrics">
            <article className="metric-card"><span>Tickets · last 30 days</span><strong>{data.analytics.totalTickets}</strong><small>Based on ticket creation date</small></article>
            <article className="metric-card"><span>Open</span><strong>{data.analytics.openTickets}</strong><small>Open or assigned</small></article>
            <article className="metric-card"><span>In progress</span><strong>{data.analytics.inProgressTickets}</strong><small>Currently being handled</small></article>
            <article className="metric-card"><span>Resolved</span><strong>{data.analytics.resolvedTickets}</strong><small>Resolved or closed</small></article>
            <article className="metric-card"><span>Avg. resolution</span><strong>{data.analytics.averageResolutionMinutes === null ? '—' : `${Math.round(data.analytics.averageResolutionMinutes / 60)}h`}</strong><small>For resolved tickets created in range</small></article>
            <article className="metric-card"><span>SLA compliance</span><strong>{data.analytics.slaCompliance.percentage === null ? '—' : `${data.analytics.slaCompliance.percentage}%`}</strong><small>Completed or overdue SLA obligations</small></article>
          </section>

          <section className="admin-summary-grid">
            <article className="surface-card admin-summary-card">
              <div className="section-title-row">
                <div><p className="eyebrow">Service levels</p><h2>Active SLA attention</h2></div>
                <Link className="text-button" to="/admin/sla">Open monitor</Link>
              </div>
              <div className="admin-kpi-pair">
                <span><strong>{data.sla.responseBreached}</strong><small>Response breaches</small></span>
                <span><strong>{data.sla.resolutionBreached}</strong><small>Resolution breaches</small></span>
              </div>
              <p className="admin-muted-line">{data.sla.approachingCount} deadlines approaching in the next hour.</p>
            </article>
            <article className="surface-card admin-summary-card">
              <div className="section-title-row">
                <div><p className="eyebrow">Team capacity</p><h2>Agent workload</h2></div>
                <Link className="text-button" to="/admin/agents">Manage agents</Link>
              </div>
              {data.analytics.agentWorkload.length === 0 ? (
                <p className="empty-inline">No agent workload is recorded in this date range.</p>
              ) : (
                <div className="admin-workload-list">
                  {data.analytics.agentWorkload.slice(0, 5).map((agent) => (
                    <div className="admin-workload-row" key={agent.id}>
                      <span>{agent.fullName}{!agent.isActive && <small> · inactive</small>}</span>
                      <strong>{agent.unresolvedTicketCount} active</strong>
                    </div>
                  ))}
                </div>
              )}
            </article>
          </section>

          <section className="staff-section" aria-labelledby="admin-recent-title">
            <div className="section-title-row">
              <div><p className="eyebrow">Latest requests</p><h2 id="admin-recent-title">Recent tickets</h2></div>
              <Link className="text-button" to="/staff/tickets">View all tickets</Link>
            </div>
            {data.recent.length === 0 ? (
              <div className="empty-panel staff-empty"><h3>No tickets to show</h3><p>New customer requests will appear here.</p></div>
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

export default AdminDashboardPage
