"use client"

import { useIsClassic } from "./ThemeProvider"

/** The one way a screen picks its variant: `light` is the classic one, `dark` the glass one */
export function useThemed<T>(light: T, dark: T): T {
  return useIsClassic() ? light : dark
}
