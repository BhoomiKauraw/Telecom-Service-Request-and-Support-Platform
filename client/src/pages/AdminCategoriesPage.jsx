import { useEffect, useState } from 'react'
import { AdminFeedback, AdminPageHeading, AdminPagination } from '../components/AdminShared.jsx'
import { api } from '../services/api.js'
import { accountStatus, adminQuery } from '../utils/admin.js'

const emptyForm = { name: '', description: '' }

function AdminCategoriesPage() {
  const [filters, setFilters] = useState({ search: '', isActive: '' })
  const [categories, setCategories] = useState([])
  const [pagination, setPagination] = useState(null)
  const [page, setPage] = useState(1)
  const [reloadKey, setReloadKey] = useState(0)
  const [editing, setEditing] = useState(null)
  const [form, setForm] = useState(emptyForm)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [busyId, setBusyId] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  useEffect(() => {
    let active = true
    api.admin.categories
      .list(adminQuery({ ...filters, page, pageSize: 20 }))
      .then((result) => {
        if (active) {
          setCategories(result.categories)
          setPagination(result.pagination)
          setError('')
        }
      })
      .catch((requestError) => { if (active) setError(requestError.message) })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [filters, page, reloadKey])

  function updateFilter(event) {
    setLoading(true)
    setError('')
    setFilters((current) => ({ ...current, [event.target.name]: event.target.value }))
    setPage(1)
  }

  function refreshCategories() {
    setLoading(true)
    setError('')
    setReloadKey((current) => current + 1)
  }

  function startEdit(category) {
    setEditing(category)
    setForm({ name: category.name, description: category.description })
    setNotice('')
    setError('')
  }

  function cancelEdit() {
    setEditing(null)
    setForm(emptyForm)
  }

  async function saveCategory(event) {
    event.preventDefault()
    setError('')
    setNotice('')
    setSaving(true)
    try {
      if (editing) {
        await api.admin.categories.update(editing.id, form)
        setNotice(`Category "${form.name.trim()}" was updated.`)
      } else {
        await api.admin.categories.create(form)
        setNotice(`Category "${form.name.trim()}" was created.`)
      }
      cancelEdit()
      setLoading(true)
      setReloadKey((current) => current + 1)
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setSaving(false)
    }
  }

  async function toggleActive(category) {
    setError('')
    setNotice('')
    setBusyId(category.id)
    try {
      await api.admin.categories.update(category.id, { isActive: !category.isActive })
      setNotice(`Category "${category.name}" is now ${accountStatus(!category.isActive).toLowerCase()}.`)
      setLoading(true)
      setReloadKey((current) => current + 1)
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setBusyId('')
    }
  }

  return (
    <main className="staff-page admin-page">
      <AdminPageHeading
        eyebrow="Support taxonomy"
        title="Category management"
        description="Create and maintain ticket categories. Deactivated categories remain attached to existing tickets."
      />
      <AdminFeedback error={error} notice={notice} onRetry={refreshCategories} />

      <section className="surface-card admin-form-card">
        <div className="section-title-row">
          <div><p className="eyebrow">{editing ? 'Update category' : 'New category'}</p><h2>{editing ? `Edit ${editing.name}` : 'Create category'}</h2></div>
          {editing && <button className="button-secondary" type="button" onClick={cancelEdit}>Cancel edit</button>}
        </div>
        <form className="admin-category-form" onSubmit={saveCategory}>
          <label className="field"><span>Name</span><input required maxLength="100" value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} /></label>
          <label className="field"><span>Description</span><textarea required maxLength="1000" rows="2" value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} /></label>
          <button className="button-primary" type="submit" disabled={saving}>{saving ? 'Saving...' : editing ? 'Save changes' : 'Create category'}</button>
        </form>
      </section>

      <section className="filter-panel admin-filter-panel" aria-label="Category filters">
        <label className="field"><span>Search categories</span><input type="search" name="search" maxLength="200" value={filters.search} onChange={updateFilter} placeholder="Category name" /></label>
        <label className="field"><span>Status</span><select name="isActive" value={filters.isActive} onChange={updateFilter}><option value="">All categories</option><option value="true">Active</option><option value="false">Inactive</option></select></label>
        {pagination && <span className="quiet-label">{pagination.total} categories</span>}
      </section>

      <section className="admin-table-card" aria-label="Categories">
        {loading ? <div className="loading-panel">Loading categories...</div> : categories.length === 0 ? (
          <div className="empty-panel staff-empty"><h2>No categories match</h2><p>Create a category or adjust the search filters.</p></div>
        ) : (
          <div className="staff-table-scroll">
            <table className="staff-ticket-table admin-table">
              <thead><tr><th>Category</th><th>Description</th><th>Status</th><th>Tickets</th><th>Actions</th></tr></thead>
              <tbody>{categories.map((category) => (
                <tr key={category.id}>
                  <td><strong>{category.name}</strong></td>
                  <td className="admin-description-cell">{category.description}</td>
                  <td><span className={`account-state${category.isActive ? ' account-state-active' : ''}`}>{accountStatus(category.isActive)}</span></td>
                  <td>{category.ticketCount}</td>
                  <td><div className="admin-row-actions">
                    <button className="text-button" type="button" onClick={() => startEdit(category)}>Edit</button>
                    <button className="text-button" type="button" disabled={busyId === category.id} onClick={() => toggleActive(category)}>{busyId === category.id ? 'Saving...' : category.isActive ? 'Deactivate' : 'Activate'}</button>
                  </div></td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        )}
        {!loading && <AdminPagination pagination={pagination} onPageChange={(nextPage) => { setLoading(true); setPage(nextPage) }} />}
      </section>
    </main>
  )
}

export default AdminCategoriesPage
