import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'

import type {
  AuthenticatedUser,
  LoginCredentials,
} from '../../types/auth'

import { clearAccessToken } from '../../lib/auth-token'
import {
  login as loginUser,
  logout as logoutUser,
  restoreSession,
} from './auth.service'

import { AuthContext } from './AuthContext'

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthenticatedUser | null>(null)
  const [isLoading, setIsLoading] = useState(true)

  useEffect(() => {
    let active = true

    const handleSessionExpired = () => {
      clearAccessToken()
      setUser(null)
      setIsLoading(false)
    }

    window.addEventListener(
      'trat:session-expired',
      handleSessionExpired,
    )

    restoreSession()
      .then((restoredUser) => {
        if (active) {
          setUser(restoredUser)
        }
      })
      .finally(() => {
        if (active) {
          setIsLoading(false)
        }
      })

    return () => {
      active = false

      window.removeEventListener(
        'trat:session-expired',
        handleSessionExpired,
      )
    }
  }, [])

  const login = useCallback(
    async (credentials: LoginCredentials) => {
      const authenticatedUser = await loginUser(credentials)
      setUser(authenticatedUser)
      return authenticatedUser
    },
    [],
  )

  const logout = useCallback(async () => {
    try {
      await logoutUser()
    } finally {
      setUser(null)
    }
  }, [])

  const completePasswordChange = useCallback(() => {
    clearAccessToken()
    setUser(null)
  }, [])

  const value = useMemo(
    () => ({
      user,
      isLoading,
      login,
      logout,
      completePasswordChange,
    }),
    [user, isLoading, login, logout, completePasswordChange],
  )

  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  )
}
