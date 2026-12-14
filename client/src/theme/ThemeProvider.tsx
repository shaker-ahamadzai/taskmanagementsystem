import { useEffect, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { ThemeContext } from './ThemeContext'
import type { ResolvedTheme, ThemePreference } from './ThemeContext'

const themeStorageKey = 'daymark-theme'
const systemPreferenceQuery = '(prefers-color-scheme: dark)'

function readPreference(): ThemePreference {
  try {
    const preference = window.localStorage.getItem(themeStorageKey)
    if (preference === 'light' || preference === 'dark') return preference
  } catch {
    return 'system'
  }
  return 'system'
}

function systemPrefersDark(): boolean {
  return window.matchMedia?.(systemPreferenceQuery).matches ?? false
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [preference, setPreference] = useState<ThemePreference>(readPreference)
  const [prefersDark, setPrefersDark] = useState(systemPrefersDark)
  const resolvedTheme: ResolvedTheme =
    preference === 'system' ? (prefersDark ? 'dark' : 'light') : preference

  useEffect(() => {
    const media = window.matchMedia?.(systemPreferenceQuery)
    if (!media) return

    const updateSystemPreference = (event: MediaQueryListEvent) => setPrefersDark(event.matches)
    media.addEventListener('change', updateSystemPreference)
    return () => media.removeEventListener('change', updateSystemPreference)
  }, [])

  useEffect(() => {
    document.documentElement.dataset.theme = resolvedTheme
    document.querySelector('meta[name="theme-color"]')?.setAttribute(
      'content',
      resolvedTheme === 'dark' ? '#0b1120' : '#f5f7fb',
    )
    try {
      if (preference === 'system') window.localStorage.removeItem(themeStorageKey)
      else window.localStorage.setItem(themeStorageKey, preference)
    } catch {
      // The selected theme remains active for this session when storage is unavailable.
    }
  }, [preference, resolvedTheme])

  const value = useMemo(
    () => ({
      preference,
      resolvedTheme,
      toggleTheme() {
        setPreference(resolvedTheme === 'dark' ? 'light' : 'dark')
      },
    }),
    [preference, resolvedTheme],
  )

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
}
