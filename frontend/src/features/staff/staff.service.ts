import api from '../../lib/api'
import type { ApiResponse } from '../../types/api'
import type {
  StaffDirectoryFilters,
  StaffDirectoryResponse,
} from './staff.types'

export const getStaffDirectory = async (
  params: StaffDirectoryFilters,
): Promise<StaffDirectoryResponse> => {
  const response = await api.get<ApiResponse<StaffDirectoryResponse>>(
    '/users/directory',
    { params },
  )

  return response.data.data
}
