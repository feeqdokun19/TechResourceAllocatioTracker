export type TaskStatus =
  | 'TODO'
  | 'IN_PROGRESS'
  | 'BLOCKED'
  | 'AWAITING_APPROVAL'
  | 'DONE'

export type TaskPriority =
  | 'LOW'
  | 'MEDIUM'
  | 'HIGH'
  | 'CRITICAL'

export interface Task {
  _id: string
  projectId: string
  parentTaskId: string | null
  title: string
  description: string
  createdBy: string
  priority: TaskPriority
  status: TaskStatus
  estimatedHours: number | null
  dueDate: string | null
  completedAt: string | null
  createdAt: string
  updatedAt: string
}

export interface CreateTaskInput {
  projectId: string
  parentTaskId?: string | null
  title: string
  description?: string
  priority?: TaskPriority
  estimatedHours?: number | null
  dueDate?: string | null
}

export interface TaskListFilters {
  page?: number
  limit?: number
  search?: string
  status?: TaskStatus
  priority?: TaskPriority
  projectId?: string
}

export interface TaskPagination {
  page: number
  limit: number
  total: number
  totalPages: number
}

export interface TasksResponse {
  tasks: Task[]
  pagination: TaskPagination
}
