export interface ApiResponse<T> {
  success: boolean
  message: string
  data: T
  code?: string
}

export interface ApiErrorResponse {
  success: false
  message: string
  code?: string
  errors?: unknown
}

export interface Pagination {
  page: number
  limit: number
  total: number
  totalPages: number
  hasNextPage: boolean
  hasPreviousPage: boolean
}
