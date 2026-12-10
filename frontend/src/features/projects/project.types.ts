export type ProjectStatus =
  | 'PLANNING'
  | 'ACTIVE'
  | 'ON_HOLD'
  | 'COMPLETED'
  | 'CANCELLED'

export type ProjectPriority =
  | 'LOW'
  | 'MEDIUM'
  | 'HIGH'
  | 'CRITICAL'

export interface Project {
  _id: string
  name: string
  code: string
  description?: string
  departmentId: string
  ownerId: string
  createdBy: string
  startDate: string
  targetEndDate: string
  actualEndDate: string | null
  status: ProjectStatus
  priority: ProjectPriority
  progress: number
  projectMembers: Array<{
    userId: string
    addedBy: string
    addedAt: string
  }>
  createdAt: string
  updatedAt: string
}

export interface ProjectsResponse {
  count: number
  projects: Project[]
}

export interface CreateProjectInput {
  name: string
  code: string
  description?: string
  departmentId: string
  ownerId: string
  startDate: string
  targetEndDate: string
  priority?: ProjectPriority
}

export interface DepartmentOption {
  _id: string
  name: string
  code: string
  description?: string
  status: 'ACTIVE' | 'INACTIVE'
}

export interface ResourceManagerOption {
  _id: string
  firstName: string
  lastName: string
  employeeId: string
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

export interface ProjectPerson {
  firstName: string
  lastName: string
  email: string
  employeeId: string
  role: string
  designation?: string
}

export interface ProjectDepartment {
  name: string
  code: string
  description?: string
  status: string
}

export interface ProjectMemberDetails {
  userId: ProjectPerson | null
  addedBy: Pick<
    ProjectPerson,
    'firstName' | 'lastName' | 'employeeId' | 'role'
  > | null
  addedAt: string
}

export interface ProjectDetails
  extends Omit<
    Project,
    'departmentId' | 'ownerId' | 'createdBy' | 'projectMembers'
  > {
  departmentId: ProjectDepartment | null
  ownerId: ProjectPerson | null
  createdBy: ProjectPerson | null
  projectMembers: ProjectMemberDetails[]
}
