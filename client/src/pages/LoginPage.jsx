import { useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import AuthPanel from '../components/AuthPanel.jsx'
import { useAuth } from '../context/useAuth.js'

function LoginPage() {
  const { login } = useAuth()
  const location = useLocation()
  const navigate = useNavigate()
  const [values, setValues] = useState({ email: '', password: '' })
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  async function handleSubmit(event) {
    event.preventDefault()
    setError('')
    setLoading(true)
    try {
      const user = await login(values)
      const destination =
        user.role === 'CUSTOMER'
          ? location.state?.from?.pathname || '/dashboard'
          : location.state?.from?.pathname || '/staff'
      navigate(destination, { replace: true })
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setLoading(false)
    }
  }

  return (
    <AuthPanel
      eyebrow="Welcome back"
      title="Sign in to your support account"
      description="Check your service requests and continue where you left off."
    >
      <form className="form-stack" onSubmit={handleSubmit}>
        {error && <p className="form-alert" role="alert">{error}</p>}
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
          <span>Password</span>
          <input
            type="password"
            name="password"
            autoComplete="current-password"
            required
            value={values.password}
            onChange={(event) => setValues({ ...values, password: event.target.value })}
          />
        </label>
        <button className="button-primary form-submit" type="submit" disabled={loading}>
          {loading ? 'Signing in...' : 'Sign in'}
        </button>
      </form>
      <p className="auth-switch">
        New to Telecom Support? <Link to="/register">Create a customer account</Link>
      </p>
    </AuthPanel>
  )
}

export default LoginPage
