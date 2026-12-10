import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { AdminFeedback, AdminPageHeading } from '../components/AdminShared.jsx'
import { api } from '../services/api.js'

const dateFormatter = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' })

function AdminSlaPage() {
  const [policies, setPolicies] = useState([])
  const [drafts, setDrafts] = useState({})
  const [overview, setOverview] = useState(null)
  const [loading, setLoading] = useState(true)
  const [reloadKey, setReloadKey] = useState(0)
  const [savingPriority, setSavingPriority] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  useEffect(() => {
    let active = true
    Promise.all([api.admin.sla.policies(), api.admin.sla.overview()])
      .then(([policyResult, overviewResult]) => {
        if (active) {
          setPolicies(policyResult.policies)
          setDrafts(Object.fromEntries(policyResult.policies.map((policy) => [
            policy.priority,
            {
              firstResponseMinutes: String(policy.firstResponseMinutes),
              resolutionMinutes: String(policy.resolutionMinutes),
            },
          ])))
          setOverview(overviewResult)
          setError('')
        }
      })
      .catch((requestError) => { if (active) setError(requestError.message) })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [reloadKey])

  function refreshSla() {
    setLoading(true)
    setError('')
    setReloadKey((current) => current + 1)
  }

  function updateDraft(priority, field, value) {
    setDrafts((current) => ({
      ...current,
      [priority]: { ...current[priority], [field]: value },
    }))
  }

  async function savePolicy(priority, event) {
    event.preventDefault()
    setError('')
    setNotice('')
    setSavingPriority(priority)
    try {
      const policy = drafts[priority]
      const result = await api.admin.sla.updatePolicy(priority, {
        firstResponseMinutes: Number(policy.firstResponseMinutes),
        resolutionMinutes: Number(policy.resolutionMinutes),
      })
      setPolicies((current) => current.map((item) => item.priority === priority ? result.policy : item))
      setNotice(`${priority} SLA targets were saved. Existing ticket deadlines are unchanged.`)
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setSavingPriority('')
    }
  }

  return (
    <main className="staff-page admin-page">
      <AdminPageHeading
        eyebrow="Service-level operations"
        title="SLA monitoring"
        description="Track first public response and resolution deadlines. Deadlines are snapshotted when each ticket is created."
      >
        <button className="button-secondary" type="button" onClick={refreshSla} disabled={loading}>Refresh monitor</button>
      </AdminPageHeading>
      <AdminFeedback error={error} notice={notice} onRetry={refreshSla} />

      {loading ? <div className="loading-panel">Loading SLA monitoring...</div> : overview ? (
        <>
          <section className="metric-grid staff-metric-grid admin-metrics" aria-label="SLA metrics">
            <article className="metric-card"><span>Response breaches</span><strong>{overview.responseBreached}</strong><small>Active unresolved tickets</small></article>
            <article className="metric-card"><span>Resolution breaches</span><strong>{overview.resolutionBreached}</strong><small>Active unresolved tickets</small></article>
            <article className="metric-card"><span>Approaching deadlines</span><strong>{overview.approachingCount}</strong><small>Within the next 60 minutes</small></article>
            <article className="metric-card"><span>Checked at</span><strong className="metric-time">{dateFormatter.format(new Date(overview.checkedAt))}</strong><small>UTC timestamps from the database</small></article>
          </section>

          <section className="surface-card admin-detail-panel">
            <div className="section-title-row">
              <div><p className="eyebrow">Live queue</p><h2>Deadlines approaching</h2></div>
              <span className="quiet-label">{overview.approaching.length} tickets shown</span>
            </div>
            {overview.approaching.length === 0 ? (
              <div className="empty-panel staff-empty"><h3>No approaching deadlines</h3><p>Unresolved tickets due within an hour will be listed here.</p></div>
            ) : (
              <div className="admin-sla-list">
                {overview.approaching.map((item) => (
                  <Link className="admin-sla-row" to={`/staff/tickets/${item.ticket.id}`} key={item.ticket.id}>
                    <span><strong>{item.ticket.ticketNumber} · {item.ticket.subject}</strong><small>{item.ticket.assignedAgent?.fullName || 'Unassigned'} · {item.ticket.status} · {item.priority}</small></span>
                    <span className="admin-sla-types">{item.approaching.map((type) => <em key={type}>{type === 'FIRST_RESPONSE' ? 'First response' : 'Resolution'}</em>)}</span>
                    <time>{dateFormatter.format(new Date(item.approaching.includes('FIRST_RESPONSE') ? item.firstResponseDueAt : item.resolutionDueAt))}</time>
                  </Link>
                ))}
              </div>
            )}
          </section>

          <section className="staff-section" aria-labelledby="sla-policy-title">
            <div className="section-title-row">
              <div><p className="eyebrow">Effective for new requests</p><h2 id="sla-policy-title">Priority targets</h2></div>
              <span className="quiet-label">Minutes · max one year</span>
            </div>
            <div className="admin-policy-grid">
              {policies.map((policy) => (
                <form className="surface-card admin-policy-card" onSubmit={(event) => savePolicy(policy.priority, event)} key={policy.priority}>
                  <div className="section-title-row">
                    <div><p className="eyebrow">{policy.priority} priority</p><h3>Service targets</h3></div>
                    <span className={`priority-badge priority-${policy.priority.toLowerCase()}`}>{policy.priority}</span>
                  </div>
                  <label className="field"><span>First response deadline (minutes)</span><input type="number" min="1" max="525600" required value={drafts[policy.priority]?.firstResponseMinutes ?? ''} onChange={(event) => updateDraft(policy.priority, 'firstResponseMinutes', event.target.value)} /></label>
                  <label className="field"><span>Resolution deadline (minutes)</span><input type="number" min="1" max="525600" required value={drafts[policy.priority]?.resolutionMinutes ?? ''} onChange={(event) => updateDraft(policy.priority, 'resolutionMinutes', event.target.value)} /></label>
                  <button className="button-primary" type="submit" disabled={savingPriority === policy.priority}>{savingPriority === policy.priority ? 'Saving...' : 'Save targets'}</button>
                  <small className="admin-policy-note">Changes only affect tickets created after the policy update.</small>
                </form>
              ))}
            </div>
          </section>
        </>
      ) : null}
    </main>
  )
}

export default AdminSlaPage
