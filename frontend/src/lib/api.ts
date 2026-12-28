import axios, {
  type AxiosError,
  type InternalAxiosRequestConfig,
} from 'axios'

import type { ApiResponse } from '../types/api'
import type { AuthTokenResponse } from '../types/auth'

import {
  clearAccessToken,
  getAccessToken,
  setAccessToken,
} from './auth-token'

const baseURL =
  import.meta.env.VITE_API_BASE_URL ??
  'http://localhost:5050/api/v1'

const api = axios.create({
  baseURL,
  withCredentials: true,
  headers: {
    'Content-Type': 'application/json',
  },
})

// This separate client prevents refresh requests from triggering
// the main client's response interceptor.
const authClient = axios.create({
  baseURL,
  withCredentials: true,
  headers: {
    'Content-Type': 'application/json',
  },
})

api.interceptors.request.use((config) => {
  const token = getAccessToken()

  if (token) {
    config.headers.Authorization = `Bearer ${token}`
  }

  return config
})

let refreshPromise: Promise<string> | null = null

interface RetryableRequestConfig
  extends InternalAxiosRequestConfig {
  _retry?: boolean
}

api.interceptors.response.use(
  (response) => response,
  async (error: AxiosError) => {
    const originalRequest =
      error.config as RetryableRequestConfig | undefined

    if (
      error.response?.status !== 401 ||
      !originalRequest ||
      originalRequest._retry
    ) {
      return Promise.reject(error)
    }

    const requestUrl = originalRequest.url ?? ''

    const isAuthenticationRequest = [
      '/auth/login',
      '/auth/refresh',
      '/auth/logout',
      '/auth/forgot-password',
      '/auth/reset-password',
    ].some((path) => requestUrl.startsWith(path))

    if (isAuthenticationRequest) {
      return Promise.reject(error)
    }

    originalRequest._retry = true

    if (!refreshPromise) {
      refreshPromise = authClient
        .post<ApiResponse<AuthTokenResponse>>('/auth/refresh')
        .then((response) => {
          const newToken = response.data.data.accessToken

          setAccessToken(newToken)

          return newToken
        })
        .finally(() => {
          refreshPromise = null
        })
    }

    try {
      const newToken = await refreshPromise

      originalRequest.headers.Authorization =
        `Bearer ${newToken}`

      return api(originalRequest)
    } catch (refreshError) {
      const status = axios.isAxiosError(refreshError)
        ? refreshError.response?.status
        : undefined

      // Invalidate the session only when the backend confirms
      // that the refresh session is no longer valid.
      if (status === 401 || status === 403) {
        clearAccessToken()

        window.dispatchEvent(
          new Event('trat:session-expired'),
        )
      }

      return Promise.reject(refreshError)
    }
  },
)

export default api
