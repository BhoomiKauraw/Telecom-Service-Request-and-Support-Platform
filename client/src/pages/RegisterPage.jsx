import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import AuthPanel from '../components/AuthPanel.jsx'
import { useAuth } from '../context/useAuth.js'

function RegisterPage() {
  const { register } = useAuth()
  const navigate = useNavigate()
  const [values, setValues] = useState({
    fullName: '',
    email: '',
    phone: '',
    password: '',
  })
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  async function handleSubmit(event) {
    event.preventDefault()
    setError('')
    setLoading(true)
    try {
      await register({
        fullName: values.fullName,
        email: values.email,
        ...(values.phone ? { phone: values.phone } : {}),
        password: values.password,
      })
      navigate('/dashboard', { replace: true })
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setLoading(false)
    }
  }

  return (
    <AuthPanel
      eyebrow="Create your account"
      title="A clearer way to get support"
      description="Create a customer account to submit and track your telecom service requests."
    >
      <form className="form-stack" onSubmit={handleSubmit}>
        {error && <p className="form-alert" role="alert">{error}</p>}
        <label className="field">
          <span>Full name</span>
          <input
            type="text"
            name="fullName"
            autoComplete="name"
            maxLength="120"
            required
            value={values.fullName}
            onChange={(event) => setValues({ ...values, fullName: event.target.value })}
          />
        </label>
        <label className="field">
          <span>Email address</span>
          <input
            type="email"
            name="email"
            autoComplete="email"
            maxLength="320"
            required
            value={values.email}
            onChange={(event) => setValues({ ...values, email: event.target.value })}
          />
        </label>
        <label className="field">
          <span>Phone number <span className="field-optional">optional</span></span>
          <input
            type="tel"
            name="phone"
            autoComplete="tel"
            maxLength="32"
            value={values.phone}
            onChange={(event) => setValues({ ...values, phone: event.target.value })}
          />
        </label>
        <label className="field">
          <span>Password</span>
          <input
            type="password"
            name="password"
            autoComplete="new-password"
            minLength="8"
            maxLength="72"
            required
            value={values.password}
            onChange={(event) => setValues({ ...values, password: event.target.value })}
          />
          <small>Use at least 8 characters.</small>
        </label>
        <button className="button-primary form-submit" type="submit" disabled={loading}>
          {loading ? 'Creating account...' : 'Create customer account'}
        </button>
      </form>
      <p className="auth-switch">
        Already have an account? <Link to="/login">Sign in</Link>
      </p>
    </AuthPanel>
  )
}

export default RegisterPage
