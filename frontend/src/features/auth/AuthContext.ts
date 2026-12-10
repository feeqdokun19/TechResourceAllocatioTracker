import { createContext } from 'react'
import type {
  AuthenticatedUser,
  LoginCredentials,
} from '../../types/auth'

export interface AuthContextValue {
  user: AuthenticatedUser | null
  isLoading: boolean
  login: (credentials: LoginCredentials) => Promise<AuthenticatedUser>
  logout: () => Promise<void>
  completePasswordChange: () => void
}

export const AuthContext = createContext<AuthContextValue | undefined>(
  undefined,
)
