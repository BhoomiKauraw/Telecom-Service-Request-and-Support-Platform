import { useCallback, useEffect, useState } from 'react'
import { Link, useLocation, useParams } from 'react-router-dom'
import Navbar from '../components/Navbar.jsx'
import { useAuth } from '../context/useAuth.js'
import { useNotificationCenter } from '../context/useNotificationCenter.js'
import { api } from '../services/api.js'

const dateFormatter = new Intl.DateTimeFormat(undefined, {
  dateStyle: 'medium',
  timeStyle: 'short',
})

const statusNames = {
  OPEN: 'Open',
  ASSIGNED: 'Assigned',
  IN_PROGRESS: 'In progress',
  RESOLVED: 'Resolved',
  CLOSED: 'Closed',
}

const actionNames = {
  TICKET_CREATED: 'Request created',
  STATUS_CHANGED: 'Status updated',
  ASSIGNED: 'Assigned to support',
  RESOLVED: 'Marked resolved',
  CLOSED: 'Request closed',
}

async function fetchTicketData(id) {
  const [ticketResult, historyResult] = await Promise.all([
    api.tickets.get(id),
    api.tickets.history(id),
  ])
  return { ticket: ticketResult.ticket, history: historyResult.history }
}

function TicketDetailsPage() {
  const { id } = useParams()
  const location = useLocation()
  const { user } = useAuth()
  const { lastTicketUpdate } = useNotificationCenter()
  const isStaff = user.role === 'AGENT' || user.role === 'ADMIN'
  const isAdmin = user.role === 'ADMIN'
  const [ticket, setTicket] = useState(null)
  const [history, setHistory] = useState([])
  const [agents, setAgents] = useState([])
  const [selectedAgentId, setSelectedAgentId] = useState('')
  const [comment, setComment] = useState('')
  const [internalMode, setInternalMode] = useState(false)
  const [resolutionNote, setResolutionNote] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState(location.state?.notice || '')
  const [commentLoading, setCommentLoading] = useState(false)
  const [closeLoading, setCloseLoading] = useState(false)
  const [assignmentLoading, setAssignmentLoading] = useState(false)
  const [claimLoading, setClaimLoading] = useState(false)
  const [statusLoading, setStatusLoading] = useState(false)

  const refreshTicket = useCallback(async () => {
    setError('')
    setLoading(true)
    try {
      const result = await fetchTicketData(id)
      setTicket(result.ticket)
      setHistory(result.history)
      setSelectedAgentId(result.ticket.assignedAgentId || '')
    } catch (requestError) {
      setError(requestError.message)
      setTicket(null)
    } finally {
      setLoading(false)
    }
  }, [id])

  useEffect(() => {
    if (lastTicketUpdate?.ticketId !== id) return undefined
    let active = true
    fetchTicketData(id)
      .then((result) => {
        if (active) {
          setTicket(result.ticket)
          setHistory(result.history)
          setSelectedAgentId(result.ticket.assignedAgentId || '')
          setError('')
        }
      })
      .catch((requestError) => {
        if (active) {
          setError(requestError.message)
          setTicket(null)
        }
      })
    return () => {
      active = false
    }
  }, [id, lastTicketUpdate])

  useEffect(() => {
    let active = true
    fetchTicketData(id)
      .then((result) => {
        if (active) {
          setTicket(result.ticket)
          setHistory(result.history)
          setSelectedAgentId(result.ticket.assignedAgentId || '')
        }
      })
      .catch((requestError) => {
        if (active) {
          setError(requestError.message)
          setTicket(null)
        }
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [id])

  useEffect(() => {
    if (!isAdmin) return undefined
    let active = true
    api.agents
      .list()
      .then(({ agents: activeAgents }) => {
        if (active) setAgents(activeAgents)
      })
      .catch((requestError) => {
        if (active) setError(requestError.message)
      })
    return () => {
      active = false
    }
  }, [isAdmin])

  async function handleComment(event) {
    event.preventDefault()
    if (!comment.trim()) return
    setError('')
    setCommentLoading(true)
    try {
      await api.tickets.comment(id, {
        body: comment.trim(),
        isInternal: isStaff && internalMode,
      })
      setComment('')
      setNotice(isStaff && internalMode ? 'Internal note added.' : 'Your comment has been added.')
      await refreshTicket()
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setCommentLoading(false)
    }
  }

  async function handleClose() {
    setError('')
    setCloseLoading(true)
    try {
      await api.tickets.close(id)
      setNotice('This support request is now closed.')
      await refreshTicket()
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setCloseLoading(false)
    }
  }

  async function handleAssign(event) {
    event.preventDefault()
    if (!selectedAgentId) return
    setError('')
    setAssignmentLoading(true)
    try {
      await api.tickets.assign(id, selectedAgentId)
      setNotice(ticket.assignedAgentId ? 'Ticket reassigned.' : 'Ticket assigned.')
      await refreshTicket()
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setAssignmentLoading(false)
    }
  }

  async function handleClaim() {
    setError('')
    setClaimLoading(true)
    try {
      await api.tickets.claim(id)
      setNotice('Ticket assigned to you.')
      await refreshTicket()
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setClaimLoading(false)
    }
  }

  async function handleStatusChange(status) {
    if (status === 'RESOLVED' && !resolutionNote.trim()) {
      setError('Add a resolution note before resolving this ticket.')
      return
    }
    setError('')
    setStatusLoading(true)
    try {
      await api.tickets.updateStatus(id, status, status === 'RESOLVED' ? resolutionNote.trim() : undefined)
      setResolutionNote('')
      setNotice(`Ticket status changed to ${statusNames[status]}.`)
      await refreshTicket()
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setStatusLoading(false)
    }
  }

  const visibleComments = ticket?.comments.filter((item) => isStaff || !item.isInternal) || []

  return (
    <div className="site-shell min-h-screen">
      {!isStaff && <Navbar />}
      <main className={isStaff ? 'staff-ticket-main' : 'app-main narrow-main'}>
        <Link className="back-link" to={isStaff ? '/staff/tickets' : '/dashboard'}>← Back to {isStaff ? 'ticket queue' : 'dashboard'}</Link>
        {loading || (ticket && ticket.id !== id) ? (
          <div className="loading-panel" aria-live="polite">Loading your request...</div>
        ) : error && !ticket ? (
          <div className="page-alert" role="alert">
            <span>{error}</span>
            <Link className="text-button" to={isStaff ? '/staff/tickets' : '/dashboard'}>
              {isStaff ? 'Return to ticket queue' : 'Return to dashboard'}
            </Link>
          </div>
        ) : ticket ? (
          <>
            {notice && <p className="success-alert" role="status">{notice}</p>}
            {error && <p className="form-alert" role="alert">{error}</p>}
            <section className="surface-card detail-card">
              <div className="detail-topline">
                <span className="ticket-number">{ticket.ticketNumber}</span>
                <div className="ticket-row-badges">
                  <span className={`status-badge status-${ticket.status.toLowerCase()}`}>
                    {statusNames[ticket.status]}
                  </span>
                  <span className={`priority-badge priority-${ticket.priority.toLowerCase()}`}>
                    {ticket.priority}
                  </span>
                </div>
              </div>
              <h1>{ticket.subject}</h1>
              <p className="detail-description">{ticket.description}</p>
              <div className="detail-meta">
                <span><small>Category</small><strong>{ticket.category.name}</strong></span>
                <span><small>Submitted</small><strong>{dateFormatter.format(new Date(ticket.createdAt))}</strong></span>
                <span><small>Last updated</small><strong>{dateFormatter.format(new Date(ticket.updatedAt))}</strong></span>
                {isStaff && <span><small>Customer</small><strong>{ticket.customer.fullName}</strong></span>}
                {isStaff && <span><small>Assigned agent</small><strong>{ticket.assignedAgent?.fullName || 'Unassigned'}</strong></span>}
              </div>
              {ticket.resolutionNote && (
                <div className="resolution-box">
                  <strong>Resolution update</strong>
                  <p>{ticket.resolutionNote}</p>
                </div>
              )}
              {ticket.status === 'RESOLVED' && !isStaff && (
                <div className="close-request-row">
                  <p>Has this resolved your issue? You can close the request when you’re ready.</p>
                  <button className="button-primary" type="button" onClick={handleClose} disabled={closeLoading}>
                    {closeLoading ? 'Closing...' : 'Close request'}
                  </button>
                </div>
              )}
            </section>

            {isStaff && (
              <>
                {isAdmin && ticket.status !== 'CLOSED' && (
                  <section className="surface-card staff-action-card" aria-labelledby="assignment-title">
                    <div className="section-title-row">
                      <div><p className="eyebrow">Administrator operation</p><h2 id="assignment-title">{ticket.assignedAgent ? 'Reassign ticket' : 'Assign ticket'}</h2></div>
                    </div>
                    {agents.length === 0 ? (
                      <p className="empty-inline">No active agents are available for assignment.</p>
                    ) : (
                      <form className="staff-action-form" onSubmit={handleAssign}>
                        <label className="field">
                          <span>Active agent</span>
                          <select
                            value={selectedAgentId}
                            onChange={(event) => setSelectedAgentId(event.target.value)}
                            required
                          >
                            <option value="" disabled>Select an agent</option>
                            {agents.map((agent) => (
                              <option value={agent.id} key={agent.id}>{agent.fullName} · {agent.activeTicketCount} active</option>
                            ))}
                          </select>
                        </label>
                        <button className="button-primary" type="submit" disabled={assignmentLoading || !selectedAgentId || selectedAgentId === ticket.assignedAgentId}>
                          {assignmentLoading ? 'Saving assignment...' : ticket.assignedAgentId ? 'Save reassignment' : 'Assign ticket'}
                        </button>
                      </form>
                    )}
                  </section>
                )}

                {ticket.status !== 'CLOSED' && (
                  <section className="surface-card staff-action-card" aria-labelledby="status-action-title">
                    <div className="section-title-row">
                      <div><p className="eyebrow">Workflow</p><h2 id="status-action-title">Update status</h2></div>
                    </div>
                    {ticket.status === 'ASSIGNED' && (
                      <div className="staff-action-form">
                        <p className="action-hint">Start working on this assigned request to move it to In progress.</p>
                        <button className="button-primary" type="button" onClick={() => handleStatusChange('IN_PROGRESS')} disabled={statusLoading}>
                          {statusLoading ? 'Updating...' : 'Start work'}
                        </button>
                      </div>
                    )}
                    {ticket.status === 'IN_PROGRESS' && (
                      <div className="staff-action-form staff-resolve-form">
                        <label className="field">
                          <span>Resolution note</span>
                          <textarea
                            rows="3"
                            maxLength="2000"
                            value={resolutionNote}
                            onChange={(event) => setResolutionNote(event.target.value)}
                            placeholder="Summarize the resolution for the customer."
                          />
                        </label>
                        <button className="button-primary" type="button" onClick={() => handleStatusChange('RESOLVED')} disabled={statusLoading || !resolutionNote.trim()}>
                          {statusLoading ? 'Resolving...' : 'Resolve ticket'}
                        </button>
                      </div>
                    )}
                    {isAdmin && ticket.status === 'RESOLVED' && (
                      <div className="staff-action-form">
                        <p className="action-hint">Close this resolved request when no further action is needed.</p>
                        <button className="button-primary" type="button" onClick={handleClose} disabled={closeLoading}>
                          {closeLoading ? 'Closing...' : 'Close ticket'}
                        </button>
                      </div>
                    )}
                    {ticket.status === 'OPEN' && !isAdmin && !ticket.assignedAgentId && (
                      <div className="staff-action-form">
                        <p className="action-hint">Claim this available request to add it to your queue.</p>
                        <button className="button-primary" type="button" onClick={handleClaim} disabled={claimLoading}>
                          {claimLoading ? 'Assigning...' : 'Assign to me'}
                        </button>
                      </div>
                    )}
                  </section>
                )}
              </>
            )}

            <section className="surface-card conversation-card" aria-labelledby="conversation-title">
              <div className="section-title-row">
                <div><p className="eyebrow">Keep the conversation going</p><h2 id="conversation-title">Updates & comments</h2></div>
              </div>
              {visibleComments.length === 0 ? (
                <p className="empty-inline">There are no comments on this request yet.</p>
              ) : (
                <div className="comment-list">
                  {visibleComments.map((item) => (
                    <article className={`comment-item${item.isInternal ? ' comment-item-internal' : ''}`} key={item.id}>
                      <div className="comment-heading">
                        <span className="comment-author">
                          <strong>{item.author.fullName}</strong>
                          {item.isInternal && <span className="internal-note-badge">Internal note</span>}
                        </span>
                        <time dateTime={item.createdAt}>{dateFormatter.format(new Date(item.createdAt))}</time>
                      </div>
                      <p>{item.body}</p>
                    </article>
                  ))}
                </div>
              )}
              {ticket.status !== 'CLOSED' && (
                <form className="comment-form" onSubmit={handleComment}>
                  {isStaff && (
                    <div className="comment-mode-switch" role="group" aria-label="Comment visibility">
                      <button
                        type="button"
                        className={!internalMode ? 'comment-mode-active' : ''}
                        onClick={() => setInternalMode(false)}
                      >
                        Public reply
                      </button>
                      <button
                        type="button"
                        className={internalMode ? 'comment-mode-active' : ''}
                        onClick={() => setInternalMode(true)}
                      >
                        Internal note
                      </button>
                    </div>
                  )}
                  <label className="field">
                    <span>{isStaff && internalMode ? 'Add an internal note' : isStaff ? 'Reply to customer' : 'Add a comment'}</span>
                    <textarea
                      name="comment"
                      rows="3"
                      maxLength="5000"
                      required
                      value={comment}
                      onChange={(event) => setComment(event.target.value)}
                      placeholder={isStaff && internalMode ? 'Only support staff can see this note.' : 'Share an update or ask a follow-up question.'}
                    />
                  </label>
                  <button className="button-primary" type="submit" disabled={commentLoading || !comment.trim()}>
                    {commentLoading ? 'Sending...' : isStaff && internalMode ? 'Add internal note' : isStaff ? 'Send reply' : 'Send comment'}
                  </button>
                </form>
              )}
            </section>

            <section className="surface-card history-card" aria-labelledby="history-title">
              <div className="section-title-row">
                <div><p className="eyebrow">A clear timeline</p><h2 id="history-title">Request history</h2></div>
              </div>
              {history.length === 0 ? (
                <p className="empty-inline">No history is available for this request yet.</p>
              ) : (
                <ol className="history-list">
                  {history.map((item) => (
                    <li key={item.id}>
                      <span className="history-dot" aria-hidden="true" />
                      <div>
                        <strong>{actionNames[item.action] || item.action.replaceAll('_', ' ')}</strong>
                        {item.oldValue && item.newValue && (
                          <p>{statusNames[item.oldValue] || item.oldValue} → {statusNames[item.newValue] || item.newValue}</p>
                        )}
                        <small>{item.actor.fullName} · {dateFormatter.format(new Date(item.createdAt))}</small>
                      </div>
                    </li>
                  ))}
                </ol>
              )}
            </section>
          </>
        ) : null}
      </main>
    </div>
  )
}

export default TicketDetailsPage
