import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { AdminFeedback, AdminPageHeading, AdminPagination } from '../components/AdminShared.jsx'
import { useAuth } from '../context/useAuth.js'
import { api } from '../services/api.js'
import { accountStatus, adminQuery } from '../utils/admin.js'

const dateFormatter = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' })
const statusNames = {
  OPEN: 'Open',
  ASSIGNED: 'Assigned',
  IN_PROGRESS: 'In progress',
  RESOLVED: 'Resolved',
  CLOSED: 'Closed',
}

function AdminUsersPage() {
  const { user: currentUser } = useAuth()
  const [filters, setFilters] = useState({ search: '', role: '', isActive: '' })
  const [users, setUsers] = useState([])
  const [pagination, setPagination] = useState(null)
  const [page, setPage] = useState(1)
  const [reloadKey, setReloadKey] = useState(0)
  const [selectedId, setSelectedId] = useState('')
  const [details, setDetails] = useState(null)
  const [detailsPage, setDetailsPage] = useState(1)
  const [loading, setLoading] = useState(true)
  const [detailsLoading, setDetailsLoading] = useState(false)
  const [busyId, setBusyId] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  useEffect(() => {
    let active = true
    const query = adminQuery({ ...filters, page, pageSize: 20 })
    api.admin.users.list(query)
      .then((result) => {
        if (active) {
          setUsers(result.users)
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
    api.admin.users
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

  function refreshUsers() {
    setLoading(true)
    setError('')
    setReloadKey((current) => current + 1)
  }

  async function toggleUserStatus(account) {
    setError('')
    setNotice('')
    setBusyId(account.id)
    try {
      const result = await api.admin.users.setActive(account.id, !account.isActive)
      setNotice(`${result.user.fullName} is now ${accountStatus(result.user.isActive).toLowerCase()}.`)
      setLoading(true)
      setReloadKey((current) => current + 1)
      if (selectedId === account.id) {
        const detail = await api.admin.users.get(selectedId, adminQuery({ page: detailsPage, pageSize: 10 }))
        setDetails(detail)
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
        eyebrow="Access administration"
        title="User management"
        description="Search accounts, review registration dates and customer request history, and manage account access."
      />
      <AdminFeedback error={error} notice={notice} onRetry={refreshUsers} />

      <section className="filter-panel admin-filter-panel" aria-label="User filters">
        <label className="field">
          <span>Search users</span>
          <input
            type="search"
            name="search"
            value={filters.search}
            maxLength="200"
            onChange={updateFilter}
            placeholder="Name or email"
          />
        </label>
        <label className="field">
          <span>Role</span>
          <select name="role" value={filters.role} onChange={updateFilter}>
            <option value="">All roles</option>
            <option value="CUSTOMER">Customer</option>
            <option value="AGENT">Agent</option>
            <option value="ADMIN">Administrator</option>
          </select>
        </label>
        <label className="field">
          <span>Account status</span>
          <select name="isActive" value={filters.isActive} onChange={updateFilter}>
            <option value="">All accounts</option>
            <option value="true">Active</option>
            <option value="false">Inactive</option>
          </select>
        </label>
        {pagination && <span className="quiet-label">{pagination.total} accounts</span>}
      </section>

      <section className="admin-table-card" aria-label="Users">
        {loading ? (
          <div className="loading-panel">Loading users...</div>
        ) : users.length === 0 ? (
          <div className="empty-panel staff-empty"><h2>No accounts match</h2><p>Try changing the search or filters.</p></div>
        ) : (
          <div className="staff-table-scroll">
            <table className="staff-ticket-table admin-table">
              <thead>
                <tr><th>User</th><th>Role</th><th>Status</th><th>Registered</th><th>Customer tickets</th><th>Actions</th></tr>
              </thead>
              <tbody>
                {users.map((account) => (
                  <tr key={account.id}>
                    <td><span className="admin-person"><strong>{account.fullName}</strong><small>{account.email}</small></span></td>
                    <td>{account.role === 'ADMIN' ? 'Administrator' : account.role === 'AGENT' ? 'Agent' : 'Customer'}</td>
                    <td><span className={`account-state${account.isActive ? ' account-state-active' : ''}`}>{accountStatus(account.isActive)}</span></td>
                    <td>{dateFormatter.format(new Date(account.createdAt))}</td>
                    <td>{account.customerTicketCount}</td>
                    <td>
                      <div className="admin-row-actions">
                        <button className="text-button" type="button" onClick={() => { setDetails(null); setDetailsLoading(true); setSelectedId(account.id); setDetailsPage(1) }}>View</button>
                        <button
                          className="text-button"
                          type="button"
                          disabled={busyId === account.id || (account.id === currentUser.id && account.isActive)}
                          onClick={() => toggleUserStatus(account)}
                        >
                          {busyId === account.id ? 'Saving...' : account.isActive ? 'Deactivate' : 'Activate'}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {!loading && <AdminPagination pagination={pagination} onPageChange={(nextPage) => { setLoading(true); setPage(nextPage) }} />}
      </section>

      {selectedId && (
        <section className="surface-card admin-detail-panel" aria-labelledby="user-detail-title">
          <div className="section-title-row">
            <div><p className="eyebrow">Account record</p><h2 id="user-detail-title">User details</h2></div>
            <button type="button" className="button-secondary" onClick={() => { setSelectedId(''); setDetails(null) }}>Close</button>
          </div>
          {detailsLoading ? <div className="loading-inline">Loading account details...</div> : details ? (
            <>
              <div className="admin-detail-grid">
                <span><small>Name</small><strong>{details.user.fullName}</strong></span>
                <span><small>Email</small><strong>{details.user.email}</strong></span>
                <span><small>Role / status</small><strong>{details.user.role} · {accountStatus(details.user.isActive)}</strong></span>
                <span><small>Registered</small><strong>{dateFormatter.format(new Date(details.user.createdAt))}</strong></span>
                <span><small>Customer tickets</small><strong>{details.user.customerTicketCount}</strong></span>
                <span><small>Assigned tickets</small><strong>{details.user.assignedTicketCount}</strong></span>
              </div>
              <h3 className="admin-subheading">Customer ticket history</h3>
              {details.tickets.length === 0 ? <p className="empty-inline">This account has no customer tickets.</p> : (
                <div className="staff-table-scroll">
                  <table className="staff-ticket-table admin-table">
                    <thead><tr><th>Ticket</th><th>Category</th><th>Status</th><th>Priority</th><th>Created</th></tr></thead>
                    <tbody>{details.tickets.map((ticket) => (
                      <tr key={ticket.id}>
                        <td><Link className="admin-inline-link" to={`/staff/tickets/${ticket.id}`}>{ticket.ticketNumber} · {ticket.subject}</Link></td>
                        <td>{ticket.category.name}</td>
                        <td>{statusNames[ticket.status]}</td>
                        <td>{ticket.priority}</td>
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

export default AdminUsersPage
