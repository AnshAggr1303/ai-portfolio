"use client"

import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react"
import { applyTheme, type Theme } from "../lib/applyTheme"

interface ThemeContextValue {
  theme: Theme
  setTheme: (theme: Theme) => void
}

const ThemeContext = createContext<ThemeContextValue | null>(null)

/** `initialTheme` is what the server put on <html>, so the first client render matches it */
export function ThemeProvider({ initialTheme, children }: { initialTheme: Theme; children: ReactNode }) {
  const [theme, setThemeState] = useState(initialTheme)

  const setTheme = useCallback((next: Theme) => {
    applyTheme(next)
    setThemeState(next)
  }, [])

  const value = useMemo(() => ({ theme, setTheme }), [theme, setTheme])

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
}

/** True in the light (classic) theme. Without a provider, as in a component test, it is dark */
export function useIsClassic(): boolean {
  return useContext(ThemeContext)?.theme === "light"
}

export function useTheme(): ThemeContextValue {
  const value = useContext(ThemeContext)
  if (!value) throw new Error("useTheme() needs a <ThemeProvider> above it")
  return value
}
