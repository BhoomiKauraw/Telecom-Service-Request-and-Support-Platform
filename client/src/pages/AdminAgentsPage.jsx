import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { AdminFeedback, AdminPageHeading, AdminPagination } from '../components/AdminShared.jsx'
import { api } from '../services/api.js'
import { accountStatus, adminQuery } from '../utils/admin.js'

const dateFormatter = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' })
const emptyForm = { fullName: '', email: '', password: '', phone: '' }
const statusNames = {
  OPEN: 'Open',
  ASSIGNED: 'Assigned',
  IN_PROGRESS: 'In progress',
  RESOLVED: 'Resolved',
  CLOSED: 'Closed',
}

function AdminAgentsPage() {
  const [filters, setFilters] = useState({ search: '', isActive: '' })
  const [agents, setAgents] = useState([])
  const [pagination, setPagination] = useState(null)
  const [page, setPage] = useState(1)
  const [reloadKey, setReloadKey] = useState(0)
  const [selectedId, setSelectedId] = useState('')
  const [details, setDetails] = useState(null)
  const [detailsPage, setDetailsPage] = useState(1)
  const [form, setForm] = useState(emptyForm)
  const [loading, setLoading] = useState(true)
  const [detailsLoading, setDetailsLoading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [busyId, setBusyId] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  useEffect(() => {
    let active = true
    api.admin.agents
      .list(adminQuery({ ...filters, page, pageSize: 20 }))
      .then((result) => {
        if (active) {
          setAgents(result.agents)
          setPagination(result.pagination)
          setError('')
        }
      })
      .catch((requestError) => { if (active) setError(requestError.message) })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [filters, page, reloadKey])

  useEffect(() => {
    if (!selectedId) return undefined
    let active = true
    api.admin.agents
      .get(selectedId, adminQuery({ page: detailsPage, pageSize: 10 }))
      .then((result) => { if (active) setDetails(result) })
      .catch((requestError) => { if (active) setError(requestError.message) })
      .finally(() => { if (active) setDetailsLoading(false) })
    return () => { active = false }
  }, [selectedId, detailsPage])

  function updateFilter(event) {
    setLoading(true)
    setError('')
    setFilters((current) => ({ ...current, [event.target.name]: event.target.value }))
    setPage(1)
  }

  function refreshAgents() {
    setLoading(true)
    setError('')
    setReloadKey((current) => current + 1)
  }

  async function createAgent(event) {
    event.preventDefault()
    setError('')
    setNotice('')
    setSaving(true)
    try {
      const result = await api.admin.agents.create(form)
      setNotice(`${result.agent.fullName} was created as an active agent.`)
      setForm(emptyForm)
      setFilters({ search: '', isActive: '' })
      setPage(1)
      setReloadKey((current) => current + 1)
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setSaving(false)
    }
  }

  async function toggleAgent(agent) {
    setError('')
    setNotice('')
    setBusyId(agent.id)
    try {
      const result = await api.admin.agents.setActive(agent.id, !agent.isActive)
      setNotice(`${result.agent.fullName} is now ${accountStatus(result.agent.isActive).toLowerCase()}.`)
      setLoading(true)
      setReloadKey((current) => current + 1)
      if (selectedId === agent.id) {
        setDetails(await api.admin.agents.get(agent.id, adminQuery({ page: detailsPage, pageSize: 10 })))
      }
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setBusyId('')
    }
  }

  return (
    <main className="staff-page admin-page">
      <AdminPageHeading
        eyebrow="Team administration"
        title="Agent management"
        description="Provision support agents, review their workload, and manage account access."
      />
      <AdminFeedback error={error} notice={notice} onRetry={refreshAgents} />

      <section className="surface-card admin-form-card">
        <div className="section-title-row">
          <div><p className="eyebrow">Secure provisioning</p><h2>Create agent account</h2></div>
        </div>
        <form className="admin-create-form" onSubmit={createAgent}>
          <label className="field"><span>Full name</span><input required maxLength="120" value={form.fullName} onChange={(event) => setForm({ ...form, fullName: event.target.value })} /></label>
          <label className="field"><span>Email</span><input required type="email" maxLength="320" value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} /></label>
          <label className="field"><span>Initial password</span><input required type="password" minLength="12" maxLength="72" value={form.password} onChange={(event) => setForm({ ...form, password: event.target.value })} /><small>At least 12 characters. The password is never returned or stored in the browser.</small></label>
          <label className="field"><span>Phone <small className="field-optional">Optional</small></span><input maxLength="32" value={form.phone} onChange={(event) => setForm({ ...form, phone: event.target.value })} /></label>
          <button className="button-primary" type="submit" disabled={saving}>{saving ? 'Creating agent...' : 'Create agent'}</button>
        </form>
      </section>

      <section className="filter-panel admin-filter-panel" aria-label="Agent filters">
        <label className="field"><span>Search agents</span><input type="search" name="search" value={filters.search} maxLength="200" onChange={updateFilter} placeholder="Name or email" /></label>
        <label className="field"><span>Account status</span><select name="isActive" value={filters.isActive} onChange={updateFilter}><option value="">All agents</option><option value="true">Active</option><option value="false">Inactive</option></select></label>
        {pagination && <span className="quiet-label">{pagination.total} agents</span>}
      </section>

      <section className="admin-table-card" aria-label="Agents">
        {loading ? <div className="loading-panel">Loading agents...</div> : agents.length === 0 ? (
          <div className="empty-panel staff-empty"><h2>No agents match</h2><p>Create an agent or adjust the search filters.</p></div>
        ) : (
          <div className="staff-table-scroll">
            <table className="staff-ticket-table admin-table">
              <thead><tr><th>Agent</th><th>Status</th><th>Assigned</th><th>Unresolved</th><th>Resolved</th><th>Registered</th><th>Actions</th></tr></thead>
              <tbody>{agents.map((agent) => (
                <tr key={agent.id}>
                  <td><span className="admin-person"><strong>{agent.fullName}</strong><small>{agent.email}</small></span></td>
                  <td><span className={`account-state${agent.isActive ? ' account-state-active' : ''}`}>{accountStatus(agent.isActive)}</span></td>
                  <td>{agent.assignedTicketCount}</td>
                  <td>{agent.unresolvedTicketCount}</td>
                  <td>{agent.resolvedTicketCount}</td>
                  <td>{dateFormatter.format(new Date(agent.createdAt))}</td>
                  <td><div className="admin-row-actions">
                    <button className="text-button" type="button" onClick={() => { setDetails(null); setDetailsLoading(true); setSelectedId(agent.id); setDetailsPage(1) }}>Workload</button>
                    <button className="text-button" type="button" disabled={busyId === agent.id} onClick={() => toggleAgent(agent)}>{busyId === agent.id ? 'Saving...' : agent.isActive ? 'Deactivate' : 'Activate'}</button>
                  </div></td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        )}
        {!loading && <AdminPagination pagination={pagination} onPageChange={(nextPage) => { setLoading(true); setPage(nextPage) }} />}
      </section>

      {selectedId && (
        <section className="surface-card admin-detail-panel" aria-labelledby="agent-workload-title">
          <div className="section-title-row">
            <div><p className="eyebrow">Individual workload</p><h2 id="agent-workload-title">Agent ticket history</h2></div>
            <button type="button" className="button-secondary" onClick={() => { setSelectedId(''); setDetails(null) }}>Close</button>
          </div>
          {detailsLoading ? <div className="loading-inline">Loading workload...</div> : details ? (
            <>
              <div className="admin-detail-grid">
                <span><small>Agent</small><strong>{details.agent.fullName}</strong></span>
                <span><small>Status</small><strong>{accountStatus(details.agent.isActive)}</strong></span>
                <span><small>Assigned tickets</small><strong>{details.agent.assignedTicketCount}</strong></span>
                <span><small>Unresolved</small><strong>{details.agent.unresolvedTicketCount}</strong></span>
                <span><small>Resolved / closed</small><strong>{details.agent.resolvedTicketCount}</strong></span>
              </div>
              {details.tickets.length === 0 ? <p className="empty-inline">No tickets are assigned to this agent.</p> : (
                <div className="staff-table-scroll">
                  <table className="staff-ticket-table admin-table">
                    <thead><tr><th>Ticket</th><th>Category</th><th>Status</th><th>Priority</th><th>Created</th></tr></thead>
                    <tbody>{details.tickets.map((ticket) => (
                      <tr key={ticket.id}>
                        <td><Link className="admin-inline-link" to={`/staff/tickets/${ticket.id}`}>{ticket.ticketNumber} · {ticket.subject}</Link></td>
                        <td>{ticket.category.name}</td><td>{statusNames[ticket.status]}</td><td>{ticket.priority}</td>
                        <td>{dateFormatter.format(new Date(ticket.createdAt))}</td>
                      </tr>
                    ))}</tbody>
                  </table>
                </div>
              )}
              <AdminPagination pagination={details.pagination} onPageChange={(nextPage) => { setDetailsLoading(true); setDetailsPage(nextPage) }} />
            </>
          ) : null}
        </section>
      )}
    </main>
  )
}

export default AdminAgentsPage
