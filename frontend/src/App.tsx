import {
  BrowserRouter,
  Navigate,
  Route,
  Routes,
  useLocation,
} from 'react-router'

import AppShell from './app/layouts/AppShell'
import { ThemeProvider } from './app/theme/ThemeProvider'
import { AuthProvider } from './features/auth/AuthProvider'
import ProtectedRoute from './features/auth/ProtectedRoute'
import LoginPage from './features/auth/LoginPage'
import ChangePasswordPage from './features/auth/ChangePasswordPage'
import DashboardPage from './features/dashboard/DashboardPage'
import ProjectsPage from './features/projects/ProjectsPage'
import ProjectDetailsPage from './features/projects/ProjectDetailsPage'
import TasksPage from './features/tasks/TasksPage'
import AccountsPage from './features/accounts/AccountsPage'
import DepartmentsPage from './features/departments/DepartmentsPage'
import StaffPage from './features/staff/StaffPage'
import ForgotPasswordPage from './features/auth/ForgotPasswordPage'
import ResetPasswordPage from './features/auth/ResetPasswordPage'


function ModulePlaceholder() {
  const location = useLocation()
  const title =
    location.pathname.split('/').filter(Boolean).at(-1) ?? 'Workspace'

  const formattedTitle = title
    .split('-')
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ')

  return (
    <section className="module-placeholder">
      <span className="module-placeholder-label">WORKSPACE MODULE</span>
      <h1>{formattedTitle}</h1>
      <p>
        This section is being prepared. Its interface and backend integration
        will be implemented in the next development stages.
      </p>
    </section>
  )
}

function App() {
  return (
    <ThemeProvider>
      <BrowserRouter>
        <AuthProvider>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route path="/forgot-password" element={<ForgotPasswordPage />} />
            <Route path="/reset-password" element={<ResetPasswordPage />} />
            <Route
              path="/change-password"
              element={
                <ProtectedRoute>
                  <ChangePasswordPage />
                </ProtectedRoute>
              }
            />

            <Route
              element={
                <ProtectedRoute>
                  <AppShell />
                </ProtectedRoute>
              }
            >
              <Route index element={<DashboardPage />} />
              <Route path="projects" element={<ProjectsPage />} />
              <Route
                path="projects/:projectId"
                element={<ProjectDetailsPage />}
              />
              <Route path="tasks" element={<TasksPage />} />
              <Route path="accounts" element={<AccountsPage />} />
              <Route path="resources" element={<ModulePlaceholder />} />
              <Route path="staff" element={<StaffPage />} />
              <Route path="departments" element={<DepartmentsPage />} />
              <Route path="skills" element={<ModulePlaceholder />} />
              <Route path="reports" element={<ModulePlaceholder />} />
              <Route path="notifications" element={<ModulePlaceholder />} />
              <Route path="audit" element={<ModulePlaceholder />} />
              <Route path="settings" element={<ModulePlaceholder />} />
              <Route path="/forgot-password" element={<ForgotPasswordPage />} />
              <Route path="/reset-password" element={<ResetPasswordPage />} />
            </Route>

            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </AuthProvider>
      </BrowserRouter>
    </ThemeProvider>
  )
}

export default App
