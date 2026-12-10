import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../context/useAuth.js'
import NotificationCenter from './NotificationCenter.jsx'

function Navbar() {
  const { user, logout } = useAuth()
  const navigate = useNavigate()
  const [menuOpen, setMenuOpen] = useState(false)
  const [logoutError, setLogoutError] = useState('')
  const [loggingOut, setLoggingOut] = useState(false)
  const closeMenu = () => setMenuOpen(false)

  async function handleLogout() {
    setLogoutError('')
    setLoggingOut(true)
    try {
      await logout()
      navigate('/', { replace: true })
    } catch (error) {
      setLogoutError(error.message)
    } finally {
      setLoggingOut(false)
    }
  }

  return (
    <header className="site-header">
      <nav className="nav-wrap" aria-label="Main navigation">
        <Link className="brand" to="/" onClick={closeMenu}>
          <span className="brand-mark" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none">
              <path d="M4 17.5a11 11 0 0 1 16 0M7 14a7 7 0 0 1 10 0m-7-3.5a3 3 0 0 1 4 0M12 19h.01" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
            </svg>
          </span>
          <span>Telecom Support</span>
        </Link>

        <button
          className="menu-toggle"
          type="button"
          aria-label={menuOpen ? 'Close navigation menu' : 'Open navigation menu'}
          aria-expanded={menuOpen}
          onClick={() => setMenuOpen((open) => !open)}
        >
          <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
            {menuOpen ? (
              <path d="m6 6 12 12M18 6 6 18" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
            ) : (
              <path d="M4 7h16M4 12h16M4 17h16" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
            )}
          </svg>
        </button>

        <div className={`nav-links${menuOpen ? ' nav-links-open' : ''}`}>
          <Link to="/#features" onClick={closeMenu}>Platform</Link>
          <Link to="/#experience" onClick={closeMenu}>How it works</Link>
          <Link to="/#contact" onClick={closeMenu}>Contact</Link>
          {user && <NotificationCenter />}
          {user?.role === 'CUSTOMER' ? (
            <>
              <Link className="nav-account-link" to="/dashboard" onClick={closeMenu}>My requests</Link>
              <button className="nav-cta nav-button" type="button" onClick={handleLogout} disabled={loggingOut}>
                {loggingOut ? 'Signing out...' : 'Sign out'}
              </button>
            </>
          ) : user ? (
            <>
              <Link className="nav-account-link" to={user.role === 'ADMIN' ? '/admin' : '/staff'} onClick={closeMenu}>
                {user.role === 'ADMIN' ? 'Admin center' : 'Operations'}
              </Link>
              <button className="nav-cta nav-button" type="button" onClick={handleLogout} disabled={loggingOut}>
                {loggingOut ? 'Signing out...' : 'Sign out'}
              </button>
            </>
          ) : (
            <>
              <Link className="nav-account-link" to="/login" onClick={closeMenu}>Sign in</Link>
              <Link className="nav-cta" to="/register" onClick={closeMenu}>
                Get support <span aria-hidden="true">&rarr;</span>
              </Link>
            </>
          )}
        </div>
      </nav>
      {logoutError && <p className="nav-error" role="alert">{logoutError}</p>}
    </header>
  )
}

export default Navbar