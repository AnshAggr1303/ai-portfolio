// Light or dark: how the choice is stored and shown. No React, so the server layout can use it too.
import { z } from "zod"

export const themeSchema = /* @__PURE__ */ z.enum(["light", "dark"])
export type Theme = z.infer<typeof themeSchema>

export const THEME_COOKIE = "theme"

const ONE_YEAR_SECONDS = 60 * 60 * 24 * 365

/** Anyone can send any cookie, so only the two known values are used */
export function resolveTheme(cookieValue: string | undefined, fallback: Theme): Theme {
  const parsed = themeSchema.safeParse(cookieValue)
  return parsed.success ? parsed.data : fallback
}

export function themeCookie(theme: Theme): string {
  return `${THEME_COOKIE}=${theme}; Path=/; Max-Age=${ONE_YEAR_SECONDS}; SameSite=Lax`
}

/** The cookie is for the next page load, data-theme for the page already open */
export function applyTheme(theme: Theme, doc: Document = document): void {
  doc.cookie = themeCookie(theme)
  doc.documentElement.dataset.theme = theme
}
