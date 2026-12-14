import { useState } from 'react'
import type { FormEvent } from 'react'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import { useAuth } from '../auth/useAuth'
import { ApiError } from '../lib/api'
import { ThemeToggle } from '../components/ThemeToggle'

export function AuthPage({ mode }: { mode: 'login' | 'register' }) {
  const isRegister = mode === 'register'
  const { user, authError, login, register } = useAuth()
  const navigate = useNavigate()
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')

  if (user) return <Navigate to="/" replace />

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    setSubmitting(true)

    try {
      if (isRegister) {
        await register(name.trim(), email.trim(), password)
      } else {
        await login(email.trim(), password)
      }
      navigate('/', { replace: true })
    } catch (requestError) {
      setError(
        requestError instanceof ApiError
          ? requestError.message
          : 'Unable to connect. Check your connection and try again.',
      )
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <main className="relative grid min-h-screen bg-surface lg:grid-cols-[1fr_0.9fr]">
      <div className="absolute right-4 top-4 z-20 sm:right-6 sm:top-6">
        <ThemeToggle />
      </div>
      <section className="flex min-h-screen items-center justify-center px-5 py-12 sm:px-10">
        <div className="w-full max-w-[420px]">
          <Link to="/login" className="mb-12 inline-flex items-center gap-3">
            <span className="grid h-10 w-10 place-items-center rounded-xl bg-indigo-600 text-white shadow-lg shadow-indigo-200">
              <svg aria-hidden="true" className="h-5 w-5" fill="none" viewBox="0 0 24 24">
                <path
                  d="m6 12 4 4 8-9"
                  stroke="currentColor"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth="2.4"
                />
              </svg>
            </span>
            <span className="text-lg font-semibold tracking-tight text-slate-900">
              Daymark
            </span>
          </Link>

          <p className="text-sm font-semibold text-accent">
            {isRegister ? 'Start organizing' : 'Welcome back'}
          </p>
          <h1 className="mt-2 text-3xl font-semibold tracking-tight text-slate-900">
            {isRegister ? 'Create your account' : 'Sign in to your workspace'}
          </h1>
          <p className="mt-2 text-sm leading-6 text-slate-500">
            {isRegister
              ? 'A calmer way to keep your work moving.'
              : 'Pick up where you left off and keep your day on track.'}
          </p>

          <form onSubmit={handleSubmit} className="mt-8 space-y-5">
            {isRegister && (
              <label className="block">
                <span className="mb-1.5 block text-xs font-semibold text-slate-700">
                  Full name
                </span>
                <input
                  autoComplete="name"
                  required
                  maxLength={100}
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  className="form-input"
                  placeholder="Your name"
                />
              </label>
            )}
            <label className="block">
              <span className="mb-1.5 block text-xs font-semibold text-slate-700">
                Email address
              </span>
              <input
                type="email"
                autoComplete="email"
                required
                maxLength={254}
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                className="form-input"
                placeholder="you@example.com"
              />
            </label>
            <label className="block">
              <span className="mb-1.5 block text-xs font-semibold text-slate-700">
                Password
              </span>
              <input
                type="password"
                autoComplete={isRegister ? 'new-password' : 'current-password'}
                required
                minLength={8}
                maxLength={128}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                className="form-input"
                placeholder={isRegister ? 'At least 8 characters' : 'Enter your password'}
              />
            </label>

            {(error || authError) && (
              <p
                role="alert"
                className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2.5 text-sm text-rose-700"
              >
                {error || authError}
              </p>
            )}

            <button type="submit" disabled={submitting} className="primary-button w-full">
              {submitting
                ? 'Please wait…'
                : isRegister
                  ? 'Create account'
                  : 'Sign in'}
            </button>
          </form>

          <p className="mt-7 text-center text-sm text-slate-500">
            {isRegister ? 'Already have an account?' : 'New to Daymark?'}{' '}
            <Link
              to={isRegister ? '/login' : '/register'}
              className="font-semibold text-accent hover:text-accent-hover"
            >
              {isRegister ? 'Sign in' : 'Create an account'}
            </Link>
          </p>
          <p className="mt-12 text-center text-xs text-slate-400">
            Workspace access is managed through your team role.
          </p>
        </div>
      </section>

      <aside className="relative hidden overflow-hidden bg-slate-950 p-12 text-white lg:flex lg:items-end">
        <div className="absolute -right-32 -top-32 h-[520px] w-[520px] rounded-full border border-indigo-300/10" />
        <div className="absolute -right-16 -top-16 h-[380px] w-[380px] rounded-full border border-indigo-300/10" />
        <div className="absolute right-20 top-28 h-64 w-64 rounded-full bg-indigo-600/20 blur-[90px]" />
        <div className="relative max-w-xl pb-8">
          <span className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-3 py-1.5 text-xs font-medium text-indigo-100">
            <span className="h-1.5 w-1.5 rounded-full bg-indigo-300" />
            Your work, in focus
          </span>
          <h2 className="mt-7 text-4xl font-semibold leading-[1.15] tracking-tight">
            Make room for the work that matters.
          </h2>
          <p className="mt-5 max-w-lg text-sm leading-7 text-slate-400">
            Keep the next step clear, organize your priorities, and see your progress
            at a glance.
          </p>
          <div className="mt-12 flex items-center gap-3 text-xs text-slate-400">
            <span className="grid h-8 w-8 place-items-center rounded-full border border-white/10 bg-white/5 text-indigo-200">
              <svg aria-hidden="true" className="h-4 w-4" fill="none" viewBox="0 0 24 24">
                <path
                  d="m6 12 4 4 8-9"
                  stroke="currentColor"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth="2"
                />
              </svg>
            </span>
            A little more focus, every day.
          </div>
        </div>
      </aside>
    </main>
  )
}
