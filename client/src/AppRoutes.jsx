import { Navigate, Route, Routes } from 'react-router-dom'
import ProtectedRoute, { AdminRoute, PublicOnlyRoute, StaffRoute } from './components/ProtectedRoute.jsx'
import AdminLayout from './components/AdminLayout.jsx'
import StaffLayout from './components/StaffLayout.jsx'
import DashboardPage from './pages/DashboardPage.jsx'
import AdminDashboardPage from './pages/AdminDashboardPage.jsx'
import AdminUsersPage from './pages/AdminUsersPage.jsx'
import AdminAgentsPage from './pages/AdminAgentsPage.jsx'
import AdminCategoriesPage from './pages/AdminCategoriesPage.jsx'
import AdminSlaPage from './pages/AdminSlaPage.jsx'
import AdminAnalyticsPage from './pages/AdminAnalyticsPage.jsx'
import AdminReportsPage from './pages/AdminReportsPage.jsx'
import HomePage from './pages/HomePage.jsx'
import LoginPage from './pages/LoginPage.jsx'
import NewTicketPage from './pages/NewTicketPage.jsx'
import RegisterPage from './pages/RegisterPage.jsx'
import StaffDashboardPage from './pages/StaffDashboardPage.jsx'
import StaffTicketsPage from './pages/StaffTicketsPage.jsx'
import TicketDetailsPage from './pages/TicketDetailsPage.jsx'

function AppRoutes() {
  return (
    <Routes>
      <Route path="/" element={<HomePage />} />
      <Route element={<PublicOnlyRoute />}>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />
      </Route>
      <Route element={<ProtectedRoute />}>
        <Route path="/dashboard" element={<DashboardPage />} />
        <Route path="/tickets/new" element={<NewTicketPage />} />
        <Route path="/tickets/:id" element={<TicketDetailsPage />} />
      </Route>
      <Route element={<StaffRoute />}>
        <Route path="/staff" element={<StaffLayout />}>
          <Route index element={<StaffDashboardPage />} />
          <Route path="tickets" element={<StaffTicketsPage />} />
          <Route path="tickets/:id" element={<TicketDetailsPage />} />
        </Route>
        <Route element={<AdminRoute />}>
          <Route path="/admin" element={<AdminLayout />}>
            <Route index element={<AdminDashboardPage />} />
            <Route path="users" element={<AdminUsersPage />} />
            <Route path="agents" element={<AdminAgentsPage />} />
            <Route path="categories" element={<AdminCategoriesPage />} />
            <Route path="sla" element={<AdminSlaPage />} />
            <Route path="analytics" element={<AdminAnalyticsPage />} />
            <Route path="reports" element={<AdminReportsPage />} />
          </Route>
        </Route>
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}

export default AppRoutes