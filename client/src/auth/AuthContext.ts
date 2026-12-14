import { createContext } from 'react'
import type { User } from '../lib/api'

export type AuthContextValue = {
  user: User | null
  loading: boolean
  authError: string
  login: (email: string, password: string) => Promise<void>
  register: (name: string, email: string, password: string) => Promise<void>
  logout: () => Promise<void>
  refreshUser: () => Promise<void>
}

export const AuthContext = createContext<AuthContextValue | null>(null)
