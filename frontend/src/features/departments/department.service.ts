import api from '../../lib/api'
import type { ApiResponse } from '../../types/api'
import type {
  CreateDepartmentInput,
  Department,
  DepartmentListResponse,
  StaffDirectoryResponse,
  UpdateDepartmentInput,
} from './department.types'

export const getDepartments = async (): Promise<DepartmentListResponse> => {
  const response = await api.get<ApiResponse<DepartmentListResponse>>(
    '/departments',
  )

  return response.data.data
}

export const createDepartment = async (
  input: CreateDepartmentInput,
): Promise<Department> => {
  const response = await api.post<ApiResponse<{ department: Department }>>(
    '/departments',
    input,
  )

  return response.data.data.department
}

export const updateDepartment = async (
  departmentId: string,
  input: UpdateDepartmentInput,
): Promise<Department> => {
  const response = await api.patch<ApiResponse<{ department: Department }>>(
    `/departments/${departmentId}`,
    input,
  )

  return response.data.data.department
}

export const appointDepartmentHead = async (
  departmentId: string,
  userId: string,
): Promise<Department> => {
  const response = await api.put<ApiResponse<{ department: Department }>>(
    `/departments/${departmentId}/head`,
    { userId },
  )

  return response.data.data.department
}

export const removeDepartmentHead = async (
  departmentId: string,
): Promise<Department> => {
  const response = await api.delete<ApiResponse<{ department: Department }>>(
    `/departments/${departmentId}/head`,
  )

  return response.data.data.department
}

export const getStaffDirectory = async (
  params: {
    page?: number
    limit?: number
    departmentId?: string
    role?: 'ADMIN' | 'RESOURCE_MANAGER'
    employmentStatus?: 'ACTIVE'
  },
): Promise<StaffDirectoryResponse> => {
  const response = await api.get<ApiResponse<StaffDirectoryResponse>>(
    '/users/directory',
    { params },
  )

  return response.data.data
}
