import * as React from 'react'
import { useLocalStorage } from '@/lib/utils'

export function useTheme() {
  const [theme, setTheme] = useLocalStorage<'light' | 'dark'>('dtt.theme', 'light')
  React.useEffect(() => { document.documentElement.classList.toggle('dark', theme === 'dark') }, [theme])
  return { theme, toggle: () => setTheme(theme === 'dark' ? 'light' : 'dark') }
}
