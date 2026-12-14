export const userRoles = ['ADMIN', 'MANAGER', 'MEMBER'] as const

export type UserRole = (typeof userRoles)[number]

export type PublicUser = {
  id: string
  name: string
  email: string
  role: UserRole
  createdAt: Date
  updatedAt: Date
}

export type AuthUser = PublicUser & {
  password: string
}

export type NewAuthUser = {
  name: string
  email: string
  password: string
  role: UserRole
}

export interface AuthUserStore {
  findByEmail(email: string): Promise<AuthUser | null>
  create(user: NewAuthUser): Promise<AuthUser>
  findPublicById(id: string): Promise<PublicUser | null>
  listPublicUsers(): Promise<PublicUser[]>
  updateRole(id: string, role: UserRole): Promise<PublicUser | null>
}

export type AuthOptions = {
  userStore: AuthUserStore
  jwtSecret: Uint8Array
  secureCookies: boolean
}
