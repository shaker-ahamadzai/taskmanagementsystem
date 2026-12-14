export class LastAdminError extends Error {
  constructor() {
    super('Cannot demote the last administrator')
    this.name = 'LastAdminError'
  }
}

export class AdminAlreadyExistsError extends Error {
  constructor() {
    super('An administrator already exists')
    this.name = 'AdminAlreadyExistsError'
  }
}

export class BootstrapUserNotFoundError extends Error {
  constructor() {
    super('No existing account matches the supplied email')
    this.name = 'BootstrapUserNotFoundError'
  }
}
