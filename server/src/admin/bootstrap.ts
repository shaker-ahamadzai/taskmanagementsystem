import type { PublicUser } from '../auth/types.js'
import { AdminAlreadyExistsError, BootstrapUserNotFoundError } from './errors.js'

export type FirstAdminTransaction = {
  countAdmins(): Promise<number>
  findUserByEmail(email: string): Promise<Pick<PublicUser, 'id' | 'email'> | null>
  promoteToAdmin(id: string): Promise<PublicUser>
}

export type FirstAdminStore = {
  transaction<T>(operation: (transaction: FirstAdminTransaction) => Promise<T>): Promise<T>
}

export function bootstrapFirstAdmin(
  store: FirstAdminStore,
  email: string,
): Promise<PublicUser> {
  return store.transaction(async (transaction) => {
    if ((await transaction.countAdmins()) > 0) {
      throw new AdminAlreadyExistsError()
    }

    const user = await transaction.findUserByEmail(email)

    if (!user) {
      throw new BootstrapUserNotFoundError()
    }

    return transaction.promoteToAdmin(user.id)
  })
}
