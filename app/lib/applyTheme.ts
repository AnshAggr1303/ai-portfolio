// The browser's half of lib/theme.ts. On its own so that the schema's library, zod, is not sent
// to visitors.
export type Theme = "light" | "dark"

export const THEME_COOKIE = "theme"

const ONE_YEAR_SECONDS = 60 * 60 * 24 * 365

export function themeCookie(theme: Theme): string {
  return `${THEME_COOKIE}=${theme}; Path=/; Max-Age=${ONE_YEAR_SECONDS}; SameSite=Lax`
}

/** The cookie is for the next page load, data-theme for the page already open */
export function applyTheme(theme: Theme, doc: Document = document): void {
  doc.cookie = themeCookie(theme)
  doc.documentElement.dataset.theme = theme
}
