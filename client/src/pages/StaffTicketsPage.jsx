import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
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

function StaffTicketsPage() {
  const { user } = useAuth()
  const { lastTicketUpdate } = useNotificationCenter()
  const isAdmin = user.role === 'ADMIN'
  const isAgent = user.role === 'AGENT'
  const [searchParams] = useSearchParams()
  const [tickets, setTickets] = useState([])
  const [pagination, setPagination] = useState(null)
  const [categories, setCategories] = useState([])
  const [agents, setAgents] = useState([])
  const [filters, setFilters] = useState({
    status: searchParams.get('status') || '',
    priority: searchParams.get('priority') || '',
    categoryId: searchParams.get('categoryId') || '',
    assignedAgentId: searchParams.get('assignedAgentId') || '',
    sortBy: searchParams.get('sortBy') || 'createdAt',
    sort: searchParams.get('sort') || 'desc',
  })
  const [searchInput, setSearchInput] = useState(searchParams.get('search') || '')
  const [search, setSearch] = useState(searchParams.get('search') || '')
  const [page, setPage] = useState(Math.max(1, Number(searchParams.get('page')) || 1))
  const [reloadKey, setReloadKey] = useState(0)
  const [claimingTicketId, setClaimingTicketId] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [lookupError, setLookupError] = useState('')

  useEffect(() => {
    let active = true
    const loadLookups = async () => {
      try {
        const [categoryResult, agentResult] = await Promise.all([
          api.categories.list(),
          isAdmin ? api.agents.list() : Promise.resolve({ agents: [] }),
        ])
        if (active) {
          setCategories(categoryResult.categories)
          setAgents(agentResult.agents)
        }
      } catch (requestError) {
        if (active) setLookupError(requestError.message)
      }
    }
    loadLookups()
    return () => {
      active = false
    }
  }, [isAdmin])

  useEffect(() => {
    const queryValues = {
      page: String(page),
      pageSize: '20',
      sort: filters.sort,
      sortBy: filters.sortBy,
      ...(filters.status ? { status: filters.status } : {}),
      ...(filters.priority ? { priority: filters.priority } : {}),
      ...(filters.categoryId ? { categoryId: filters.categoryId } : {}),
      ...(isAdmin && filters.assignedAgentId ? { assignedAgentId: filters.assignedAgentId } : {}),
      ...(search ? { search } : {}),
    }
    const query = new URLSearchParams(queryValues).toString()

    let active = true
    api.tickets
      .list(query)
      .then((result) => {
        if (active) {
          setTickets(result.tickets)
          setPagination(result.pagination)
          setError('')
        }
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
  }, [filters, isAdmin, lastTicketUpdate, page, reloadKey, search])

  function updateFilter(event) {
    const { name, value } = event.target
    setLoading(true)
    setError('')
    setPage(1)
    setFilters((current) => ({ ...current, [name]: value }))
  }

  function submitSearch(event) {
    event.preventDefault()
    setLoading(true)
    setError('')
    setPage(1)
    setSearch(searchInput.trim())
  }

  function clearFilters() {
    setLoading(true)
    setError('')
    setSearchInput('')
    setSearch('')
    setPage(1)
    setFilters({
      status: '',
      priority: '',
      categoryId: '',
      assignedAgentId: '',
      sortBy: 'createdAt',
      sort: 'desc',
    })
  }

  async function claimTicket(ticketId) {
    setError('')
    setClaimingTicketId(ticketId)
    try {
      await api.tickets.claim(ticketId)
      setReloadKey((current) => current + 1)
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setClaimingTicketId('')
    }
  }

  return (
    <main className="staff-page">
      <header className="staff-page-heading">
        <div>
          <p className="eyebrow">{isAdmin ? 'Global ticket monitoring' : 'Your ticket queue'}</p>
          <h1>{isAdmin ? 'All tickets' : 'Available and assigned tickets'}</h1>
          <p>{isAdmin ? 'Search, filter, and route customer requests.' : 'Claim open requests or continue work assigned to you.'}</p>
        </div>
        {pagination && <span className="queue-total">{pagination.total} tickets</span>}
      </header>

      {lookupError && <p className="form-alert" role="alert">{lookupError}</p>}
      <section className="filter-panel" aria-label="Ticket filters">
        <form className="ticket-search-form" onSubmit={submitSearch}>
          <label className="field search-field">
            <span>Search tickets</span>
            <input
              type="search"
              name="search"
              maxLength="200"
              value={searchInput}
              onChange={(event) => setSearchInput(event.target.value)}
              placeholder="Ticket number or subject"
            />
          </label>
          <button className="button-primary" type="submit">Search</button>
        </form>
        <div className="filter-controls">
          <label className="field">
            <span>Status</span>
            <select name="status" value={filters.status} onChange={updateFilter}>
              <option value="">All statuses</option>
              {Object.entries(statusNames).map(([value, label]) => <option value={value} key={value}>{label}</option>)}
            </select>
          </label>
          <label className="field">
            <span>Priority</span>
            <select name="priority" value={filters.priority} onChange={updateFilter}>
              <option value="">All priorities</option>
              {['LOW', 'MEDIUM', 'HIGH', 'URGENT'].map((value) => <option value={value} key={value}>{value}</option>)}
            </select>
          </label>
          <label className="field">
            <span>Category</span>
            <select name="categoryId" value={filters.categoryId} onChange={updateFilter}>
              <option value="">All categories</option>
              {categories.map((category) => <option value={category.id} key={category.id}>{category.name}</option>)}
            </select>
          </label>
          {isAdmin && (
            <label className="field">
              <span>Assigned agent</span>
              <select name="assignedAgentId" value={filters.assignedAgentId} onChange={updateFilter}>
                <option value="">All agents</option>
                {agents.map((agent) => <option value={agent.id} key={agent.id}>{agent.fullName}</option>)}
              </select>
            </label>
          )}
          <label className="field">
            <span>Sort by</span>
            <select name="sortBy" value={filters.sortBy} onChange={updateFilter}>
              <option value="createdAt">Created date</option>
              <option value="priority">Priority</option>
            </select>
          </label>
          <label className="field">
            <span>Direction</span>
            <select name="sort" value={filters.sort} onChange={updateFilter}>
              <option value="desc">Descending</option>
              <option value="asc">Ascending</option>
            </select>
          </label>
          <button className="clear-filter-button" type="button" onClick={clearFilters}>Clear filters</button>
        </div>
      </section>

      {error && (
        <div className="page-alert" role="alert">
          <span>{error}</span>
          <button
            className="text-button"
            type="button"
            onClick={() => {
              setLoading(true)
              setReloadKey((current) => current + 1)
            }}
          >
            Retry
          </button>
        </div>
      )}

      <section className="staff-table-section" aria-label="Tickets">
        {loading ? (
          <div className="loading-panel" aria-live="polite">Loading tickets...</div>
        ) : tickets.length === 0 ? (
          <div className="empty-panel staff-empty">
            <h2>No tickets match these filters</h2>
            <p>Try changing your search or clearing one of the filters.</p>
            <button type="button" className="button-secondary" onClick={clearFilters}>Clear filters</button>
          </div>
        ) : (
          <>
            <div className="staff-table-scroll">
              <table className="staff-ticket-table">
                <thead>
                  <tr>
                    <th scope="col">Ticket</th>
                    <th scope="col">Customer</th>
                    <th scope="col">Category</th>
                    <th scope="col">Priority</th>
                    <th scope="col">Status</th>
                    <th scope="col">Created</th>
                    <th scope="col">Assigned agent</th>
                    {isAgent && <th scope="col">Action</th>}
                  </tr>
                </thead>
                <tbody>
                  {tickets.map((ticket) => (
                    <tr key={ticket.id}>
                      <td>
                        <Link className="staff-ticket-link" to={`/staff/tickets/${ticket.id}`}>
                          <strong>{ticket.ticketNumber}</strong>
                          <span>{ticket.subject}</span>
                        </Link>
                      </td>
                      <td>{ticket.customer.fullName}</td>
                      <td>{ticket.category.name}</td>
                      <td><span className={`priority-badge priority-${ticket.priority.toLowerCase()}`}>{ticket.priority}</span></td>
                      <td><span className={`status-badge status-${ticket.status.toLowerCase()}`}>{statusNames[ticket.status]}</span></td>
                      <td>{dateFormatter.format(new Date(ticket.createdAt))}</td>
                      <td>{ticket.assignedAgent?.fullName || <span className="unassigned-label">Unassigned</span>}</td>
                      {isAgent && (
                        <td>
                          {ticket.status === 'OPEN' && !ticket.assignedAgentId ? (
                            <button
                              className="button-secondary"
                              type="button"
                              disabled={claimingTicketId === ticket.id}
                              onClick={() => claimTicket(ticket.id)}
                            >
                              {claimingTicketId === ticket.id ? 'Claiming...' : 'Assign to me'}
                            </button>
                          ) : null}
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {pagination && (
              <div className="pagination-bar">
                <span>Showing {pagination.total === 0 ? 0 : (page - 1) * pagination.pageSize + 1}–{Math.min(page * pagination.pageSize, pagination.total)} of {pagination.total}</span>
                <div>
                  <button type="button" className="button-secondary" disabled={page <= 1} onClick={() => { setLoading(true); setPage((current) => current - 1) }}>Previous</button>
                  <span>Page {pagination.page} of {Math.max(pagination.totalPages, 1)}</span>
                  <button type="button" className="button-secondary" disabled={page >= pagination.totalPages} onClick={() => { setLoading(true); setPage((current) => current + 1) }}>Next</button>
                </div>
              </div>
            )}
          </>
        )}
      </section>
    </main>
  )
}

export default StaffTicketsPage
