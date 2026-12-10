import { useEffect, useState } from 'react'
import { AdminFeedback, AdminPageHeading } from '../components/AdminShared.jsx'
import { useNotificationCenter } from '../context/useNotificationCenter.js'
import { api } from '../services/api.js'
import { adminQuery } from '../utils/admin.js'

const statusNames = {
  OPEN: 'Open',
  ASSIGNED: 'Assigned',
  IN_PROGRESS: 'In progress',
  RESOLVED: 'Resolved',
  CLOSED: 'Closed',
}

function initialRange() {
  const to = new Date()
  const from = new Date(to.getTime() - 29 * 24 * 60 * 60 * 1000)
  return { from: from.toISOString().slice(0, 10), to: to.toISOString().slice(0, 10) }
}

function Distribution({ title, rows }) {
  const max = Math.max(1, ...rows.map((row) => row.count))
  return (
    <article className="surface-card admin-chart-card">
      <div className="section-title-row"><div><p className="eyebrow">Distribution</p><h2>{title}</h2></div></div>
      {rows.length === 0 ? <p className="empty-inline">No data for this range.</p> : (
        <div className="admin-bars">
          {rows.map((row) => (
            <div className="admin-bar-row" key={row.priority || row.categoryId || row.status}>
              <span>{row.priority || row.categoryName || statusNames[row.status] || row.status}</span>
              <span className="admin-bar-track"><span style={{ width: `${Math.max(3, (row.count / max) * 100)}%` }} /></span>
              <strong>{row.count}</strong>
            </div>
          ))}
        </div>
      )}
    </article>
  )
}

function AdminAnalyticsPage() {
  const { lastTicketUpdate } = useNotificationCenter()
  const [range, setRange] = useState(initialRange)
  const [appliedRange, setAppliedRange] = useState(initialRange)
  const [analytics, setAnalytics] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    api.admin
      .analytics(adminQuery(appliedRange))
      .then((result) => { if (active) setAnalytics(result) })
      .catch((requestError) => { if (active) setError(requestError.message) })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [appliedRange, lastTicketUpdate])

  function submitRange(event) {
    event.preventDefault()
    setError('')
    setLoading(true)
    setAppliedRange({ ...range })
  }

  const dailyRows = analytics?.dailyTrend.slice(-14) || []
  const dailyMax = Math.max(1, ...dailyRows.map((row) => row.count))
  const weeklyRows = analytics?.weeklyTrend.slice(-12) || []

  return (
    <main className="staff-page admin-page">
      <AdminPageHeading
        eyebrow="Operational intelligence"
        title="Analytics"
        description="Explore ticket volume, resolution performance, service-level compliance, and agent workload."
      />
      <form className="surface-card admin-date-form" onSubmit={submitRange}>
        <label className="field"><span>From</span><input type="date" required value={range.from} onChange={(event) => setRange({ ...range, from: event.target.value })} /></label>
        <label className="field"><span>To</span><input type="date" required value={range.to} onChange={(event) => setRange({ ...range, to: event.target.value })} /></label>
        <button className="button-primary" type="submit" disabled={loading}>Apply range</button>
        <small>Maximum range: 366 days. Ticket volume is grouped by ticket creation date.</small>
      </form>

      <AdminFeedback error={error} />
      {loading ? <div className="loading-panel">Calculating analytics...</div> : analytics ? (
        <>
          <section className="metric-grid staff-metric-grid admin-metrics" aria-label="Analytics summary">
            <article className="metric-card"><span>Total tickets</span><strong>{analytics.totalTickets}</strong><small>Created in selected range</small></article>
            <article className="metric-card"><span>Open</span><strong>{analytics.openTickets}</strong><small>Open or assigned</small></article>
            <article className="metric-card"><span>In progress</span><strong>{analytics.inProgressTickets}</strong><small>Current status</small></article>
            <article className="metric-card"><span>Resolved</span><strong>{analytics.resolvedTickets}</strong><small>Resolved or closed</small></article>
            <article className="metric-card"><span>Avg. resolution</span><strong>{analytics.averageResolutionMinutes === null ? '—' : `${(analytics.averageResolutionMinutes / 60).toFixed(1)}h`}</strong><small>Elapsed time from creation</small></article>
            <article className="metric-card"><span>SLA compliance</span><strong>{analytics.slaCompliance.percentage === null ? '—' : `${analytics.slaCompliance.percentage}%`}</strong><small>{analytics.slaCompliance.metObligations} of {analytics.slaCompliance.eligibleObligations} due obligations met</small></article>
          </section>

          <section className="admin-chart-grid">
            <Distribution title="Ticket status" rows={Object.entries(analytics.statusCounts).map(([status, count]) => ({ status, count }))} />
            <Distribution title="Volume by priority" rows={analytics.priorityVolume} />
            <Distribution title="Volume by category" rows={analytics.categoryVolume} />
            <article className="surface-card admin-chart-card">
              <div className="section-title-row"><div><p className="eyebrow">SLA outcomes</p><h2>Compliance</h2></div></div>
              <div className="admin-kpi-pair">
                <span><strong>{analytics.slaCompliance.responseEligible ? Math.round((analytics.slaCompliance.responseMet / analytics.slaCompliance.responseEligible) * 100) : '—'}{analytics.slaCompliance.responseEligible ? '%' : ''}</strong><small>First response</small></span>
                <span><strong>{analytics.slaCompliance.resolutionEligible ? Math.round((analytics.slaCompliance.resolutionMet / analytics.slaCompliance.resolutionEligible) * 100) : '—'}{analytics.slaCompliance.resolutionEligible ? '%' : ''}</strong><small>Resolution</small></span>
              </div>
              <p className="admin-muted-line">Unexpired, incomplete targets are not counted as met or breached.</p>
            </article>
          </section>

          <section className="admin-chart-grid">
            <article className="surface-card admin-chart-card admin-trend-card">
              <div className="section-title-row"><div><p className="eyebrow">Daily</p><h2>Ticket trend · recent days</h2></div></div>
              {dailyRows.length === 0 ? <p className="empty-inline">No ticket activity in this range.</p> : (
                <div className="admin-daily-bars">
                  {dailyRows.map((row) => (
                    <div className="admin-daily-column" key={row.date}>
                      <strong>{row.count}</strong>
                      <span style={{ height: `${Math.max(4, (row.count / dailyMax) * 100)}%` }} />
                      <small>{new Date(row.date).toLocaleDateString(undefined, { month: 'short', day: 'numeric', timeZone: 'UTC' })}</small>
                    </div>
                  ))}
                </div>
              )}
            </article>
            <article className="surface-card admin-chart-card">
              <div className="section-title-row"><div><p className="eyebrow">Weekly</p><h2>Ticket trend · recent weeks</h2></div></div>
              {weeklyRows.length === 0 ? <p className="empty-inline">No weekly activity in this range.</p> : (
                <div className="admin-bars">
                  {weeklyRows.map((row) => (
                    <div className="admin-bar-row" key={row.date}>
                      <span>{new Date(row.date).toLocaleDateString(undefined, { month: 'short', day: 'numeric', timeZone: 'UTC' })}</span>
                      <span className="admin-bar-track"><span style={{ width: `${Math.max(3, (row.count / Math.max(1, ...weeklyRows.map((item) => item.count))) * 100)}%` }} /></span>
                      <strong>{row.count}</strong>
                    </div>
                  ))}
                </div>
              )}
            </article>
          </section>

          <section className="surface-card admin-detail-panel">
            <div className="section-title-row"><div><p className="eyebrow">Team operations</p><h2>Agent workload distribution</h2></div></div>
            {analytics.agentWorkload.length === 0 ? <p className="empty-inline">No assigned ticket workload in this range.</p> : (
              <div className="staff-table-scroll">
                <table className="staff-ticket-table admin-table">
                  <thead><tr><th>Agent</th><th>Account</th><th>Unresolved</th><th>Resolved / closed</th></tr></thead>
                  <tbody>{analytics.agentWorkload.map((agent) => (
                    <tr key={agent.id}><td>{agent.fullName}</td><td>{agent.isActive ? 'Active' : 'Inactive'}</td><td>{agent.unresolvedTicketCount}</td><td>{agent.resolvedTicketCount}</td></tr>
                  ))}</tbody>
                </table>
              </div>
            )}
          </section>
        </>
      ) : null}
    </main>
  )
}

export default AdminAnalyticsPage
