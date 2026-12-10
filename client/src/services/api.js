const configuredBaseUrl = import.meta.env.PROD
  ? '/api'
  : import.meta.env.VITE_API_BASE_URL || '/api'
const baseUrl = configuredBaseUrl.replace(/\/+$/, '')

export class ApiError extends Error {
  constructor(message, status, errors = []) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.errors = errors
  }
}

async function request(path, options = {}) {
  const headers = new Headers(options.headers)
  let body = options.body

  if (body !== undefined) {
    headers.set('Content-Type', 'application/json')
    body = JSON.stringify(body)
  }

  let response
  try {
    response = await fetch(`${baseUrl}${path}`, {
      ...options,
      headers,
      body,
      credentials: 'include',
    })
  } catch {
    throw new ApiError('Unable to reach the support service. Check your connection and try again.', 0)
  }

  let result
  try {
    result = await response.json()
  } catch {
    result = null
  }

  if (response.status === 401 && !path.startsWith('/auth/')) {
    window.dispatchEvent(new CustomEvent('support:unauthorized'))
  }

  if (!response.ok) {
    throw new ApiError(
      result?.message || `The request failed (${response.status}).`,
      response.status,
      result?.errors || [],
    )
  }

  return result
}

async function download(path) {
  let response
  try {
    response = await fetch(`${baseUrl}${path}`, { credentials: 'include' })
  } catch {
    throw new ApiError('Unable to reach the support service. Check your connection and try again.', 0)
  }

  if (response.status === 401) {
    window.dispatchEvent(new CustomEvent('support:unauthorized'))
  }
  if (!response.ok) {
    let result
    try {
      result = await response.json()
    } catch {
      result = null
    }
    throw new ApiError(
      result?.message || `The request failed (${response.status}).`,
      response.status,
      result?.errors || [],
    )
  }

  const disposition = response.headers.get('content-disposition') || ''
  const filename = disposition.match(/filename="([^"]+)"/i)?.[1] || 'report.csv'
  return { blob: await response.blob(), filename }
}

export const api = {
  auth: {
    current: () => request('/auth/me'),
    login: (credentials) => request('/auth/login', { method: 'POST', body: credentials }),
    register: (profile) => request('/auth/register', { method: 'POST', body: profile }),
    logout: () => request('/auth/logout', { method: 'POST' }),
  },
  tickets: {
    list: (query = '') => request(`/tickets${query ? `?${query}` : ''}`),
    listMine: (query = '') => request(`/tickets/my${query ? `?${query}` : ''}`),
    get: (id) => request(`/tickets/${encodeURIComponent(id)}`),
    create: (ticket) => request('/tickets', { method: 'POST', body: ticket }),
    comment: (id, comment) =>
      request(`/tickets/${encodeURIComponent(id)}/comments`, {
        method: 'POST',
        body: comment,
      }),
    history: (id) => request(`/tickets/${encodeURIComponent(id)}/history`),
    assign: (id, assignedAgentId) =>
      request(`/tickets/${encodeURIComponent(id)}/assign`, {
        method: 'PATCH',
        body: { assignedAgentId },
      }),
    claim: (id) =>
      request(`/tickets/${encodeURIComponent(id)}/claim`, { method: 'PATCH' }),
    updateStatus: (id, status, note) =>
      request(`/tickets/${encodeURIComponent(id)}/status`, {
        method: 'PATCH',
        body: { status, ...(note ? { note } : {}) },
      }),
    close: (id) =>
      request(`/tickets/${encodeURIComponent(id)}/status`, {
        method: 'PATCH',
        body: { status: 'CLOSED' },
      }),
  },
  categories: {
    list: () => request('/categories'),
  },
  agents: {
    list: () => request('/agents'),
  },
  notifications: {
    list: (filters = {}) => {
      const query = new URLSearchParams({
        ...(filters.page ? { page: String(filters.page) } : {}),
        ...(filters.pageSize ? { pageSize: String(filters.pageSize) } : {}),
        ...(filters.unread !== undefined ? { unread: String(filters.unread) } : {}),
      }).toString()
      return request(`/notifications${query ? `?${query}` : ''}`)
    },
    unreadCount: () => request('/notifications/unread-count'),
    markRead: (id) =>
      request(`/notifications/${encodeURIComponent(id)}/read`, { method: 'PATCH' }),
    markAllRead: () => request('/notifications/read-all', { method: 'PATCH' }),
  },
  admin: {
    users: {
      list: (query = '') => request(`/admin/users${query ? `?${query}` : ''}`),
      get: (id, query = '') =>
        request(`/admin/users/${encodeURIComponent(id)}${query ? `?${query}` : ''}`),
      setActive: (id, isActive) =>
        request(`/admin/users/${encodeURIComponent(id)}/status`, {
          method: 'PATCH',
          body: { isActive },
        }),
    },
    agents: {
      list: (query = '') => request(`/admin/agents${query ? `?${query}` : ''}`),
      get: (id, query = '') =>
        request(`/admin/agents/${encodeURIComponent(id)}${query ? `?${query}` : ''}`),
      create: (profile) => request('/admin/agents', { method: 'POST', body: profile }),
      setActive: (id, isActive) =>
        request(`/admin/agents/${encodeURIComponent(id)}/status`, {
          method: 'PATCH',
          body: { isActive },
        }),
    },
    categories: {
      list: (query = '') => request(`/admin/categories${query ? `?${query}` : ''}`),
      create: (category) => request('/admin/categories', { method: 'POST', body: category }),
      update: (id, category) =>
        request(`/admin/categories/${encodeURIComponent(id)}`, {
          method: 'PATCH',
          body: category,
        }),
    },
    sla: {
      policies: () => request('/admin/sla/policies'),
      updatePolicy: (priority, policy) =>
        request(`/admin/sla/policies/${encodeURIComponent(priority)}`, {
          method: 'PUT',
          body: policy,
        }),
      overview: () => request('/admin/sla/overview'),
    },
    analytics: (query = '') => request(`/admin/analytics${query ? `?${query}` : ''}`),
    report: (type, query = '') =>
      download(`/admin/reports/${encodeURIComponent(type)}.csv${query ? `?${query}` : ''}`),
  },
}
