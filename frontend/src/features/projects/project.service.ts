import api from '../../lib/api'
import type { ApiResponse } from '../../types/api'
import type {
  CreateProjectInput,
  DepartmentOption,
  Project,
  ProjectDetails,
  ProjectsResponse,
  ResourceManagerOption,
} from './project.types'

interface DepartmentsResponse {
  count: number
  departments: DepartmentOption[]
}

interface StaffDirectoryResponse {
  employees: ResourceManagerOption[]
  pagination: {
    page: number
    limit: number
    total: number
    totalPages: number
    hasNextPage: boolean
    hasPreviousPage: boolean
  }
}

export const getProjects = async (): Promise<ProjectsResponse> => {
  const response =
    await api.get<ApiResponse<ProjectsResponse>>('/projects')

  return response.data.data
}

export const getDepartments = async (): Promise<DepartmentOption[]> => {
  const response =
    await api.get<ApiResponse<DepartmentsResponse>>('/departments')

  return response.data.data.departments
}

export const getResourceManagers =
  async (): Promise<ResourceManagerOption[]> => {
    const response = await api.get<ApiResponse<StaffDirectoryResponse>>(
      '/users/directory',
      {
        params: {
          role: 'RESOURCE_MANAGER',
          employmentStatus: 'ACTIVE',
          limit: 100,
          page: 1,
        },
      },
    )

    return response.data.data.employees
  }

export const createProject = async (
  input: CreateProjectInput,
): Promise<Project> => {
  const response = await api.post<ApiResponse<{ project: Project }>>(
    '/projects',
    input,
  )

  return response.data.data.project
}

export const getProjectById = async (
  projectId: string,
): Promise<ProjectDetails> => {
  const response = await api.get<
    ApiResponse<{ project: ProjectDetails }>
  >(`/projects/${projectId}`)

  return response.data.data.project
}
