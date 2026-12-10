export function AdminPageHeading({ eyebrow, title, description, children }) {
  return (
    <header className="staff-page-heading">
      <div>
        <p className="eyebrow">{eyebrow}</p>
        <h1>{title}</h1>
        <p>{description}</p>
      </div>
      {children}
    </header>
  )
}

export function AdminFeedback({ error, notice, onRetry }) {
  if (error) {
    return (
      <div className="page-alert" role="alert">
        <span>{error}</span>
        {onRetry && <button className="text-button" type="button" onClick={onRetry}>Retry</button>}
      </div>
    )
  }
  if (notice) return <p className="success-alert" role="status">{notice}</p>
  return null
}

export function AdminPagination({ pagination, onPageChange }) {
  if (!pagination || pagination.totalPages <= 1) return null
  return (
    <div className="pagination-bar">
      <span>
        Showing {(pagination.page - 1) * pagination.pageSize + 1}–
        {Math.min(pagination.page * pagination.pageSize, pagination.total)} of {pagination.total}
      </span>
      <div>
        <button
          type="button"
          className="button-secondary"
          disabled={pagination.page <= 1}
          onClick={() => onPageChange(pagination.page - 1)}
        >
          Previous
        </button>
        <span>Page {pagination.page} of {pagination.totalPages}</span>
        <button
          type="button"
          className="button-secondary"
          disabled={pagination.page >= pagination.totalPages}
          onClick={() => onPageChange(pagination.page + 1)}
        >
          Next
        </button>
      </div>
    </div>
  )
}

