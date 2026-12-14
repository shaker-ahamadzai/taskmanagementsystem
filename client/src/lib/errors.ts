import { ApiError } from './api'

export function apiErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof ApiError) {
    if (error.status === 401) return 'Your session has expired. Please sign in again.'
    if (error.status === 403) return 'You do not have permission to do that.'
    if (error.status === 404) return 'This item could not be found or is no longer available.'
    return error.message
  }

  return error instanceof Error ? error.message : fallback
}
