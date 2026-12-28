import type { Pagination } from '../../types/api'

export type StaffRole =
  | 'SUPER_ADMIN'
  | 'ADMIN'
  | 'MINI_ADMIN'
  | 'RESOURCE_MANAGER'
  | 'DEVELOPER'
  | 'STAKEHOLDER'

export type StaffEmploymentStatus =
  | 'ACTIVE'
  | 'INACTIVE'
  | 'TERMINATED'

export type StaffAvailabilityStatus =
  | 'FREE'
  | 'PARTIALLY_ALLOCATED'
  | 'FULLY_ALLOCATED'
  | 'OVERALLOCATED'
  | 'OOO'

export interface StaffDepartment {
  _id: string
  name: string
  code: string
}

export interface StaffEmployee {
  _id: string
  firstName: string
  lastName: string
  employeeId?: string
  role: StaffRole
  designation?: string
  department: StaffDepartment | null
  employmentStatus: StaffEmploymentStatus
  availabilityStatus: StaffAvailabilityStatus
  weeklyCapacityHours: number
}

export interface StaffDirectoryFilters {
  page: number
  limit: number
  search?: string
  departmentId?: string
  role?: StaffRole
  availabilityStatus?: StaffAvailabilityStatus
  employmentStatus?: StaffEmploymentStatus
}

export interface StaffDirectoryResponse {
  employees: StaffEmployee[]
  pagination: Pagination
}
