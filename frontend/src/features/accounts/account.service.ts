import api from '../../lib/api'
import type { ApiResponse } from '../../types/api'
import type {
  AccountDirectoryFilters,
  AccountDirectoryResponse,
  PasswordResetResponse,
} from './account.types'

export const getManagedAccounts = async (
  filters: AccountDirectoryFilters,
): Promise<AccountDirectoryResponse> => {
  const response = await api.get<ApiResponse<AccountDirectoryResponse>>(
    '/users/accounts',
    {
      params: filters,
    },
  )

  return response.data.data
}

export const resetManagedAccountPassword = async (
  userId: string,
): Promise<PasswordResetResponse> => {
  const response = await api.post<ApiResponse<PasswordResetResponse>>(
    `/users/${userId}/reset-password`,
  )

  return response.data.data
}
