import type { Pagination } from '../../types/api'

export type AccountRole =
  | 'SUPER_ADMIN'
  | 'ADMIN'
  | 'MINI_ADMIN'
  | 'RESOURCE_MANAGER'
  | 'DEVELOPER'
  | 'STAKEHOLDER'

export type AccountStatus =
  | 'PENDING'
  | 'ACTIVE'
  | 'SUSPENDED'
  | 'DISABLED'

export type EmploymentStatus =
  | 'ACTIVE'
  | 'INACTIVE'
  | 'TERMINATED'

export interface ManagedAccount {
  id: string
  firstName: string
  lastName: string
  email: string
  employeeId?: string
  role: AccountRole
  designation?: string
  department: {
    id: string
    name: string
    code: string
  } | null
  accountStatus: AccountStatus
  employmentStatus: EmploymentStatus
  mustChangePassword: boolean
  lastLoginAt: string | null
  createdAt: string
  updatedAt: string
}

export interface AccountDirectoryFilters {
  page: number
  limit: number
  search?: string
  role?: AccountRole
  accountStatus?: AccountStatus
  employmentStatus?: EmploymentStatus
}

export interface AccountDirectoryResponse {
  accounts: ManagedAccount[]
  pagination: Pagination
}

export interface PasswordResetResponse {
  user: {
    userId: string
    email: string
    firstName: string
    lastName: string
    role: AccountRole
  }
  temporaryPassword: string
}
