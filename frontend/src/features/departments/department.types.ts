import type { Pagination } from '../../types/api'

export type DepartmentStatus = 'ACTIVE' | 'INACTIVE'

export type DepartmentHeadRole = 'ADMIN' | 'RESOURCE_MANAGER'

export interface Department {
  _id: string
  name: string
  code: string
  description?: string
  headOfDepartmentId: string | null
  status: DepartmentStatus
  createdAt: string
  updatedAt: string
}

export interface DepartmentListResponse {
  count: number
  departments: Department[]
}

export interface CreateDepartmentInput {
  name: string
  code: string
  description?: string
}

export interface UpdateDepartmentInput {
  name?: string
  code?: string
  description?: string
  status?: DepartmentStatus
}

export interface StaffDirectoryEmployee {
  _id: string
  firstName: string
  lastName: string
  employeeId?: string
  role: string
  designation?: string
  department: {
    _id: string
    name: string
    code: string
  } | null
  employmentStatus: string
  availabilityStatus: string
  weeklyCapacityHours: number
}

export interface StaffDirectoryResponse {
  employees: StaffDirectoryEmployee[]
  pagination: Pagination
}
