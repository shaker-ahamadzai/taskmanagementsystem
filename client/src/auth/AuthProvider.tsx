import { useEffect, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { ApiError, authApi } from '../lib/api'
import type { User } from '../lib/api'
import { AuthContext } from './AuthContext'

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [loading, setLoading] = useState(true)
  const [authError, setAuthError] = useState('')

  useEffect(() => {
    let active = true

    authApi
      .me()
      .then(({ user: currentUser }) => {
        if (active) setUser(currentUser)
      })
      .catch((error: unknown) => {
        if (active && (!(error instanceof ApiError) || error.status !== 401)) {
          setAuthError(
            error instanceof ApiError
              ? error.message
              : 'Unable to reach the API. Start the server and try again.',
          )
        }
      })
      .finally(() => {
        if (active) setLoading(false)
      })

    return () => {
      active = false
    }
  }, [])

  useEffect(() => {
    function handleExpiredSession() {
      setUser(null)
      setAuthError('Your session has expired. Please sign in again.')
    }

    window.addEventListener('auth:expired', handleExpiredSession)
    return () => window.removeEventListener('auth:expired', handleExpiredSession)
  }, [])

  const value = useMemo(
    () => ({
      user,
      loading,
      authError,
      async login(email: string, password: string) {
        const result = await authApi.login(email, password)
        setUser(result.user)
        setAuthError('')
      },
      async register(name: string, email: string, password: string) {
        const result = await authApi.register(name, email, password)
        setUser(result.user)
        setAuthError('')
      },
      async logout() {
        await authApi.logout()
        setUser(null)
        setAuthError('')
      },
      async refreshUser() {
        const result = await authApi.me()
        setUser(result.user)
        setAuthError('')
      },
    }),
    [user, loading, authError],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
