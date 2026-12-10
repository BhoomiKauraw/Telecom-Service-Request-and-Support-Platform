import { NavLink, Outlet } from 'react-router-dom'
import Navbar from './Navbar.jsx'
import { useAuth } from '../context/useAuth.js'

function StaffLayout() {
  const { user } = useAuth()
  const isAdmin = user.role === 'ADMIN'

  return (
    <div className="site-shell min-h-screen">
      <Navbar />
      <div className="staff-layout">
        <aside className="staff-sidebar" aria-label="Staff navigation">
          <div className="staff-sidebar-heading">
            <span className="staff-sidebar-kicker">{isAdmin ? 'Administrator' : 'Support team'}</span>
            <strong>{isAdmin ? 'Operations' : 'Agent desk'}</strong>
          </div>
          <nav className="staff-nav">
            <NavLink to="/staff" end className={({ isActive }) => `staff-nav-link${isActive ? ' staff-nav-active' : ''}`}>
              <span aria-hidden="true">⌂</span> Overview
            </NavLink>
            <NavLink to="/staff/tickets" className={({ isActive }) => `staff-nav-link${isActive ? ' staff-nav-active' : ''}`}>
              <span aria-hidden="true">▤</span> {isAdmin ? 'All tickets' : 'Assigned tickets'}
            </NavLink>
          </nav>
          <div className="staff-user-card">
            <span className="staff-user-avatar" aria-hidden="true">{user.fullName.slice(0, 1).toUpperCase()}</span>
            <span><strong>{user.fullName}</strong><small>{isAdmin ? 'Administrator' : 'Support agent'}</small></span>
          </div>
        </aside>
        <div className="staff-content">
          <Outlet />
        </div>
      </div>
    </div>
  )
}

export default StaffLayout
