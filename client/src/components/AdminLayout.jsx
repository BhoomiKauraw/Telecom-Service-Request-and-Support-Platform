import { NavLink, Outlet } from 'react-router-dom'
import Navbar from './Navbar.jsx'
import { useAuth } from '../context/useAuth.js'

const links = [
  ['/', 'Overview', '⌂'],
  ['/users', 'Users', '◉'],
  ['/agents', 'Agents', '◎'],
  ['/categories', 'Categories', '▦'],
  ['/sla', 'SLA monitoring', '◷'],
  ['/analytics', 'Analytics', '▥'],
  ['/reports', 'Reports', '⇩'],
]

function AdminLayout() {
  const { user } = useAuth()

  return (
    <div className="site-shell min-h-screen">
      <Navbar />
      <div className="staff-layout admin-layout">
        <aside className="staff-sidebar admin-sidebar" aria-label="Administration navigation">
          <div className="staff-sidebar-heading">
            <span className="staff-sidebar-kicker">Administration</span>
            <strong>Control center</strong>
          </div>
          <nav className="staff-nav admin-nav">
            {links.map(([path, label, icon]) => (
              <NavLink
                to={`/admin${path === '/' ? '' : path}`}
                end={path === '/'}
                className={({ isActive }) => `staff-nav-link${isActive ? ' staff-nav-active' : ''}`}
                key={path}
              >
                <span aria-hidden="true">{icon}</span>{label}
              </NavLink>
            ))}
          </nav>
          <div className="staff-user-card">
            <span className="staff-user-avatar" aria-hidden="true">
              {user.fullName.slice(0, 1).toUpperCase()}
            </span>
            <span><strong>{user.fullName}</strong><small>Administrator</small></span>
          </div>
        </aside>
        <div className="staff-content"><Outlet /></div>
      </div>
    </div>
  )
}

export default AdminLayout
