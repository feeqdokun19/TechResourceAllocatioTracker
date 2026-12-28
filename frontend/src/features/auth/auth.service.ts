import type { ApiResponse } from '../../types/api'
import type {
  AuthenticatedUser,
  AuthTokenResponse,
  LoginCredentials,
} from '../../types/auth'

import api from '../../lib/api'
import {
  clearAccessToken,
  setAccessToken,
} from '../../lib/auth-token'

interface CurrentUserResponse {
  user: AuthenticatedUser
}

let restorePromise: Promise<AuthenticatedUser | null> | null = null

async function getCurrentUser(): Promise<AuthenticatedUser> {
  const response = await api.get<ApiResponse<CurrentUserResponse>>(
    '/auth/me',
  )

  return response.data.data.user
}

export async function restoreSession(): Promise<AuthenticatedUser | null> {
  if (!restorePromise) {
    restorePromise = (async () => {
      try {
        const response = await api.post<ApiResponse<AuthTokenResponse>>(
          '/auth/refresh',
        )

        setAccessToken(response.data.data.accessToken)

        return await getCurrentUser()
      } catch {
        clearAccessToken()
        return null
      }
    })().finally(() => {
      restorePromise = null
    })
  }

  return restorePromise
}

export async function login(
  credentials: LoginCredentials,
): Promise<AuthenticatedUser> {
  try {
    const response = await api.post<ApiResponse<AuthTokenResponse>>(
      '/auth/login',
      credentials,
    )

    setAccessToken(response.data.data.accessToken)

    return await getCurrentUser()
  } catch (error) {
    clearAccessToken()
    throw error
  }
}

export async function logout(): Promise<void> {
  try {
    await api.post('/auth/logout')
  } finally {
    clearAccessToken()
  }
}

export async function requestPasswordReset(
  email: string,
): Promise<void> {
  await api.post('/auth/forgot-password', {
    email: email.trim(),
  })
}

export async function resetPassword(input: {
  token: string
  newPassword: string
  confirmPassword: string
}): Promise<void> {
  await api.post('/auth/reset-password', input)
}