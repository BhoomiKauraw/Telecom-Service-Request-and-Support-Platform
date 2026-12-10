import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { useAuth } from '../context/useAuth.js'

function ProtectedRoute() {
  const { user, loading } = useAuth()
  const location = useLocation()

  if (loading) {
    return <main className="page-loading" aria-live="polite">Restoring your secure session...</main>
  }
  if (!user) {
    return <Navigate to="/login" replace state={{ from: location }} />
  }
  if (user.role !== 'CUSTOMER') {
    return <Navigate to="/" replace />
  }
  return <Outlet />
}

export function PublicOnlyRoute() {
  const { user, loading } = useAuth()

  if (loading) {
    return <main className="page-loading" aria-live="polite">Restoring your secure session...</main>
  }
  if (user) {
    return <Navigate to={user.role === 'CUSTOMER' ? '/dashboard' : user.role === 'ADMIN' ? '/admin' : '/staff'} replace />
  }
  return <Outlet />
}

export function StaffRoute() {
  const { user, loading } = useAuth()
  const location = useLocation()

  if (loading) {
    return <main className="page-loading" aria-live="polite">Restoring your secure session...</main>
  }
  if (!user) {
    return <Navigate to="/login" replace state={{ from: location }} />
  }
  if (!['AGENT', 'ADMIN'].includes(user.role)) {
    return <Navigate to="/dashboard" replace />
  }
  return <Outlet />
}

export function AdminRoute() {
  const { user, loading } = useAuth()
  const location = useLocation()

  if (loading) {
    return <main className="page-loading" aria-live="polite">Restoring your secure session...</main>
  }
  if (!user) {
    return <Navigate to="/login" replace state={{ from: location }} />
  }
  if (user.role !== 'ADMIN') {
    return <Navigate to={user.role === 'CUSTOMER' ? '/dashboard' : '/staff'} replace />
  }
  return <Outlet />
}

export default ProtectedRoute
