export type UserRole =
  | 'SUPER_ADMIN'
  | 'ADMIN'
  | 'MINI_ADMIN'
  | 'RESOURCE_MANAGER'
  | 'DEVELOPER'
  | 'STAKEHOLDER'

export type ManagerScope = 'CENTRAL' | 'DEPARTMENTAL'

export interface AuthenticatedUser {
  id: string
  email: string
  firstName: string
  lastName: string
  role: UserRole
  departmentId: string | null
  managerScope?: ManagerScope
  mustChangePassword?: boolean
}

export interface AuthTokenResponse {
  user: Record<string, unknown>
  accessToken: string
}

export interface LoginCredentials {
  email: string
  password: string
}
