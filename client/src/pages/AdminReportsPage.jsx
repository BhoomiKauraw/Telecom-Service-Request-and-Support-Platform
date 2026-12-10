import { useState } from 'react'
import { AdminFeedback, AdminPageHeading } from '../components/AdminShared.jsx'
import { api } from '../services/api.js'
import { adminQuery } from '../utils/admin.js'

function initialRange() {
  const to = new Date()
  const from = new Date(to.getTime() - 29 * 24 * 60 * 60 * 1000)
  return { from: from.toISOString().slice(0, 10), to: to.toISOString().slice(0, 10) }
}

const reports = [
  {
    type: 'tickets',
    title: 'Ticket report',
    description: 'Ticket number, subject, state, priority, category, assigned agent, and timestamps.',
  },
  {
    type: 'agents',
    title: 'Agent performance',
    description: 'Assigned, unresolved, resolved, and average resolution-time totals by agent.',
  },
  {
    type: 'sla',
    title: 'SLA compliance',
    description: 'Snapshot deadlines, first public response, resolution timing, and breach outcomes.',
  },
]

function AdminReportsPage() {
  const [range, setRange] = useState(initialRange)
  const [busyReport, setBusyReport] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  async function downloadReport(type) {
    setError('')
    setNotice('')
    setBusyReport(type)
    try {
      const { blob, filename } = await api.admin.report(type, adminQuery(range))
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = filename
      document.body.append(link)
      link.click()
      link.remove()
      window.setTimeout(() => URL.revokeObjectURL(url), 1000)
      setNotice(`${reports.find((report) => report.type === type).title} downloaded.`)
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setBusyReport('')
    }
  }

  return (
    <main className="staff-page admin-page">
      <AdminPageHeading
        eyebrow="Operational exports"
        title="Reports"
        description="Export date-scoped reports for support volume, agent outcomes, and SLA performance."
      />
      <AdminFeedback error={error} notice={notice} />
      <form className="surface-card admin-date-form" onSubmit={(event) => event.preventDefault()}>
        <label className="field"><span>From</span><input type="date" required value={range.from} onChange={(event) => setRange({ ...range, from: event.target.value })} /></label>
        <label className="field"><span>To</span><input type="date" required value={range.to} onChange={(event) => setRange({ ...range, to: event.target.value })} /></label>
        <span className="admin-range-hint">Reports use UTC date boundaries and are limited to 366 days.</span>
      </form>

      <section className="admin-report-grid" aria-label="Available reports">
        {reports.map((report) => (
          <article className="surface-card admin-report-card" key={report.type}>
            <span className="admin-report-mark" aria-hidden="true">CSV</span>
            <h2>{report.title}</h2>
            <p>{report.description}</p>
            <button
              type="button"
              className="button-primary"
              disabled={Boolean(busyReport)}
              onClick={() => downloadReport(report.type)}
            >
              {busyReport === report.type ? 'Preparing export...' : 'Download CSV'}
            </button>
          </article>
        ))}
      </section>
      <p className="admin-privacy-note">Exports omit passwords, authentication tokens, phone numbers, and customer email addresses.</p>
    </main>
  )
}

export default AdminReportsPage
