import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import Navbar from '../components/Navbar.jsx'
import { api } from '../services/api.js'

function NewTicketPage() {
  const navigate = useNavigate()
  const [categories, setCategories] = useState([])
  const [categoriesLoading, setCategoriesLoading] = useState(true)
  const [categoryError, setCategoryError] = useState('')
  const [values, setValues] = useState({
    subject: '',
    description: '',
    categoryId: '',
    priority: 'MEDIUM',
  })
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    let active = true
    api.categories
      .list()
      .then(({ categories: availableCategories }) => {
        if (!active) return
        setCategories(availableCategories)
        if (availableCategories[0]) {
          setValues((current) => ({ ...current, categoryId: availableCategories[0].id }))
        }
      })
      .catch((requestError) => {
        if (active) setCategoryError(requestError.message)
      })
      .finally(() => {
        if (active) setCategoriesLoading(false)
      })
    return () => {
      active = false
    }
  }, [])

  async function handleSubmit(event) {
    event.preventDefault()
    setError('')
    setLoading(true)
    try {
      const { ticket } = await api.tickets.create(values)
      navigate(`/tickets/${ticket.id}`, {
        replace: true,
        state: { notice: 'Your support request has been submitted.' },
      })
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="site-shell min-h-screen">
      <Navbar />
      <main className="app-main narrow-main">
        <Link className="back-link" to="/dashboard">← Back to dashboard</Link>
        <section className="form-page-heading">
          <p className="eyebrow">We’re here to help</p>
          <h1>Tell us what’s going on.</h1>
          <p>Share a few details so our support team can get to the right solution.</p>
        </section>
        <form className="surface-card form-stack ticket-form" onSubmit={handleSubmit}>
          {error && <p className="form-alert" role="alert">{error}</p>}
          {categoryError && <p className="form-alert" role="alert">{categoryError}</p>}
          {categoriesLoading ? (
            <div className="loading-inline" aria-live="polite">Loading support categories...</div>
          ) : categories.length === 0 ? (
            <p className="empty-inline">No active support categories are available right now.</p>
          ) : (
            <>
              <label className="field">
                <span>Subject</span>
                <input
                  type="text"
                  name="subject"
                  minLength="1"
                  maxLength="200"
                  required
                  value={values.subject}
                  onChange={(event) => setValues({ ...values, subject: event.target.value })}
                  placeholder="A short summary of the issue"
                />
              </label>
              <label className="field">
                <span>Description</span>
                <textarea
                  name="description"
                  minLength="1"
                  maxLength="10000"
                  rows="6"
                  required
                  value={values.description}
                  onChange={(event) => setValues({ ...values, description: event.target.value })}
                  placeholder="Include what happened and when you first noticed it."
                />
                <small>{values.description.length}/10000 characters</small>
              </label>
              <div className="form-grid">
                <label className="field">
                  <span>Category</span>
                  <select
                    name="categoryId"
                    required
                    value={values.categoryId}
                    onChange={(event) => setValues({ ...values, categoryId: event.target.value })}
                  >
                    {categories.map((category) => (
                      <option value={category.id} key={category.id}>{category.name}</option>
                    ))}
                  </select>
                </label>
                <label className="field">
                  <span>Priority</span>
                  <select
                    name="priority"
                    value={values.priority}
                    onChange={(event) => setValues({ ...values, priority: event.target.value })}
                  >
                    <option value="LOW">Low</option>
                    <option value="MEDIUM">Medium</option>
                    <option value="HIGH">High</option>
                    <option value="URGENT">Urgent</option>
                  </select>
                </label>
              </div>
              <div className="form-actions">
                <Link className="button-secondary" to="/dashboard">Cancel</Link>
                <button className="button-primary" type="submit" disabled={loading || categoriesLoading}>
                  {loading ? 'Submitting request...' : 'Submit request'}
                </button>
              </div>
            </>
          )}
        </form>
      </main>
    </div>
  )
}

export default NewTicketPage
