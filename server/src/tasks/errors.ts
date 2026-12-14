export class AssigneeNotFoundError extends Error {
  constructor() {
    super('Assignee not found')
    this.name = 'AssigneeNotFoundError'
  }
}

export class InvalidAssigneeRoleError extends Error {
  constructor() {
    super('Managers may assign tasks only to Members')
    this.name = 'InvalidAssigneeRoleError'
  }
}

export class TaskPermissionError extends Error {
  constructor() {
    super('Task operation is not allowed for this role')
    this.name = 'TaskPermissionError'
  }
}
