import { BrowserRouter, Navigate, Outlet, Route, Routes } from 'react-router-dom'
import { AuthProvider } from './auth/AuthProvider'
import { useAuth } from './auth/useAuth'
import { AppLayout } from './components/AppLayout'
import { ToastProvider } from './components/ToastProvider'
import { AuthPage } from './pages/AuthPage'
import { DashboardPage } from './pages/DashboardPage'
import { ProfilePage } from './pages/ProfilePage'
import { TaskDetailPage } from './pages/TaskDetailPage'
import { TaskEditorPage } from './pages/TaskEditorPage'
import { TasksPage } from './pages/TasksPage'
import { UserManagementPage } from './pages/UserManagementPage'
import type { UserRole } from './lib/api'

function ProtectedRoute() {
  const { user, loading } = useAuth()

  if (loading) {
    return (
      <main className="grid min-h-screen place-items-center bg-slate-50">
        <p className="text-sm font-medium text-slate-500">Loading your workspace…</p>
      </main>
    )
  }

  return user ? <Outlet /> : <Navigate to="/login" replace />
}

function PublicRoute() {
  const { user, loading } = useAuth()

  if (loading) {
    return (
      <main className="grid min-h-screen place-items-center bg-slate-50">
        <p className="text-sm font-medium text-slate-500">Loading your workspace…</p>
      </main>
    )
  }

  return user ? <Navigate to="/" replace /> : <Outlet />
}

export function RoleRoute({ roles }: { roles: UserRole[] }) {
  const { user, loading } = useAuth()

  if (loading) {
    return (
      <main className="grid min-h-screen place-items-center bg-slate-50">
        <p className="text-sm font-medium text-slate-500">Loading your workspace…</p>
      </main>
    )
  }

  return user && roles.includes(user.role) ? <Outlet /> : <Navigate to="/" replace />
}

function AppRoutes() {
  return (
    <Routes>
      <Route element={<PublicRoute />}>
        <Route path="/login" element={<AuthPage mode="login" />} />
        <Route path="/register" element={<AuthPage mode="register" />} />
      </Route>
      <Route element={<ProtectedRoute />}>
        <Route element={<AppLayout />}>
          <Route index element={<DashboardPage />} />
          <Route path="/tasks" element={<TasksPage />} />
          <Route path="/tasks/:id" element={<TaskDetailPage />} />
          <Route element={<RoleRoute roles={['ADMIN', 'MANAGER']} />}>
            <Route path="/tasks/new" element={<TaskEditorPage key="create" />} />
            <Route path="/tasks/:id/edit" element={<TaskEditorPage key="edit" />} />
          </Route>
          <Route element={<RoleRoute roles={['ADMIN']} />}>
            <Route path="/users" element={<UserManagementPage />} />
          </Route>
          <Route path="/profile" element={<ProfilePage />} />
        </Route>
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}

function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <ToastProvider>
          <AppRoutes />
        </ToastProvider>
      </BrowserRouter>
    </AuthProvider>
  )
}

export default App
