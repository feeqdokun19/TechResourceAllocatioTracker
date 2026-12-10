import { Navigate, useLocation } from 'react-router'
import type { ReactNode } from 'react'
import { useAuth } from './useAuth'

export default function ProtectedRoute({
  children,
}: {
  children: ReactNode
}) {
  const { user, isLoading } = useAuth()
  const location = useLocation()

  if (isLoading) {
    return (
      <div className="auth-loading">
        <div className="auth-spinner" />
        <p>Restoring your secure session...</p>
      </div>
    )
  }

  if (!user) {
    return <Navigate to="/login" replace />
  }

  const isPasswordChangePage = location.pathname === '/change-password'

  if (user.mustChangePassword && !isPasswordChangePage) {
    return <Navigate to="/change-password" replace />
  }

  if (!user.mustChangePassword && isPasswordChangePage) {
    return <Navigate to="/" replace />
  }

  return children
}
