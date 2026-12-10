import api from '../../lib/api'
import type { ApiResponse } from '../../types/api'
import type {
  CreateTaskInput,
  Task,
  TaskListFilters,
  TasksResponse,
} from './task.types'

export const getTasks = async (
  filters: TaskListFilters = {},
): Promise<TasksResponse> => {
  const response = await api.get<ApiResponse<TasksResponse>>('/tasks', {
    params: filters,
  })

  return response.data.data
}

export const createTask = async (
  input: CreateTaskInput,
): Promise<Task> => {
  const response = await api.post<ApiResponse<{ task: Task }>>(
    '/tasks',
    input,
  )

  return response.data.data.task
}
