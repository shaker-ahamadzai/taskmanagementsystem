npm run admin:bootstrap -- existing-account@example.com# Task Management

A simple task management application with a React + TypeScript + Vite client and an Express + TypeScript API.

## Requirements

- Node.js 20.19+ or 22.12+
- npm

## Setup

Install dependencies in each application:

```sh
npm install --prefix client
npm install --prefix server
```

Copy `client/.env.example` to `client/.env` and `server/.env.example` to `server/.env` if you need to change the default local settings. The server environment file contains placeholders only.

## Local PostgreSQL setup

1. Install and start PostgreSQL. In pgAdmin's query tool or `psql`, create a local database:

   ```sql
   CREATE DATABASE taskmanagement;
   ```

2. In PowerShell, copy the server environment example, then edit `server/.env` and replace the example username and password with your local PostgreSQL credentials:

   ```powershell
   Copy-Item server\.env.example server\.env
   ```

   ```text
   DATABASE_URL="postgresql://USER:PASSWORD@localhost:5432/taskmanagement?schema=public"
   ```

   URL-encode any special characters in the username or password.

3. Generate a signing secret and set it as `JWT_SECRET` in `server/.env`:

   ```powershell
   node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
   ```

4. From the `server` directory, validate the schema and generate the Prisma Client:

   ```sh
   npm run prisma:validate
   npm run prisma:generate
   ```

5. To create and apply the initial development migration to your local database, run:

   ```sh
   npm run prisma:migrate -- --name init
   ```

   This development migration command is not for production databases.

## Authentication API

- `POST /api/auth/register` creates an account and signs it in.
- `POST /api/auth/login` signs in with an email and password.
- `POST /api/auth/logout` clears the authentication cookie.
- `GET /api/auth/me` returns the signed-in user's profile.

The browser must send requests with credentials enabled to use the HTTP-only cookie.

## Admin user management

The Admin-only user-management API is:

- `GET /api/admin/users` lists safe user profiles.
- `POST /api/admin/users/managers` creates a Manager.
- `POST /api/admin/users/members` creates a Member.
- `PATCH /api/admin/users/:id/role` changes a user's role with JSON such as
  `{ "role": "MANAGER" }`.

Admins and Managers can request the minimal team directory from
`GET /api/team/users`. It returns user IDs, names, and roles only; it is used to
show task creators/assignees and to populate role-appropriate assignment choices.

Account creation accepts `name`, `email`, and `password`; the role is determined
by the endpoint. Passwords are hashed with Argon2id and never returned.

To bootstrap the first Admin, first create a normal account through registration,
then from the `server` directory run this command with that account's email:

```powershell
npm run admin:bootstrap -- existing-account@example.com
```

The command is local/operator-controlled, refuses to run if an Admin already
exists, and does not change public registration behavior.

## Task API

All task routes require the `task_auth` cookie returned by registration or login.
Task visibility and permissions are enforced by the API:

- Admins can view and manage all tasks and assign them to any existing user.
- Managers can view all team tasks and create, edit, delete, or reassign only
  tasks they created. They can assign tasks only to Members.
- Members can view tasks assigned to them and update only those tasks' status.

The API always records the authenticated creator; clients cannot set
`createdById`.

- `POST /api/tasks` is available to Admins and Managers and requires an
  `assigneeId`. Example JSON:

  ```json
  {
    "title": "Prepare portfolio",
    "description": "Finish the project overview",
    "status": "IN_PROGRESS",
    "priority": "HIGH",
    "dueDate": "2027-01-15",
    "assigneeId": "2b682404-8e10-4a63-bb5f-903a18a70f90"
  }
  ```

  Returns `201` with `{ "task": { ... } }`.
- `GET /api/tasks` lists all tasks for Admins and Managers, or only assigned
  tasks for Members. Optional query parameters:
  `search`, `status`, `priority`, `page` (default `1`), and `limit`
  (default `20`, maximum `100`). Returns `{ "tasks": [...], "pagination": {...} }`.
- `GET /api/tasks/:id` returns `{ "task": { ... } }` if the caller is allowed
  to view the task.
- `PATCH /api/tasks/:id` lets Admins update any task; Managers update tasks
  they created; Members update only `status` on tasks assigned to them. Admins
  can assign to any existing user, while Managers can assign only to Members.
  Set `description` or `dueDate` to `null` to clear them.
- `DELETE /api/tasks/:id` lets Admins delete any task and Managers delete tasks
  they created. Members cannot delete tasks.

`dueDate` accepts a calendar date (`YYYY-MM-DD`) or a timezone-aware ISO
datetime. Invalid input returns `400`; unauthenticated requests return `401`;
forbidden actions return `403`; unknown or inaccessible tasks/assignees return
`404`.

Invalid input returns `400`, missing or non-owned tasks return `404`, and
unauthenticated requests return `401`.

## Run locally

Start these in separate terminals from the project root:

```sh
npm run dev:client
npm run dev:server
```

The client runs at <http://localhost:5173>. The API health check is at <http://localhost:3000/api/health>.

## Checks

```sh
npm run build
npm test
```

`npm test` runs the client role-aware UI tests and the complete server API test suite.
