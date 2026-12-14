import { useTheme } from '../theme/useTheme'

export function ThemeToggle() {
  const { resolvedTheme, toggleTheme } = useTheme()
  const nextTheme = resolvedTheme === 'dark' ? 'light' : 'dark'
  const iconPath = resolvedTheme === 'dark'
    ? 'M12 3v2 M12 19v2 M3 12h2 M19 12h2 M5.64 5.64l1.42 1.42 M16.94 16.94l1.42 1.42 M18.36 5.64l-1.42 1.42 M7.06 16.94l-1.42 1.42 M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z'
    : 'M20.5 14.2A8.5 8.5 0 0 1 9.8 3.5 8.5 8.5 0 1 0 20.5 14.2Z'

  return (
    <button
      type="button"
      className="icon-button min-h-10 px-2.5 sm:px-3"
      aria-label={`Switch to ${nextTheme} theme`}
      aria-pressed={resolvedTheme === 'dark'}
      onClick={toggleTheme}
      title={`Switch to ${nextTheme} theme`}
    >
      <svg aria-hidden="true" className="h-4 w-4" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.7" viewBox="0 0 24 24">
        <path d={iconPath} />
      </svg>
      <span className="hidden sm:inline">{resolvedTheme === 'dark' ? 'Dark' : 'Light'}</span>
    </button>
  )
}
