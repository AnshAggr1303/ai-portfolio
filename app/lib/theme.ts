// Light or dark: how the choice is stored and shown. No React, so the server layout can use it too.
import { z } from "zod"
import type { Theme } from "./applyTheme"

export * from "./applyTheme"

export const themeSchema = /* @__PURE__ */ z.enum(["light", "dark"]) satisfies z.ZodType<Theme>

/** Anyone can send any cookie, so only the two known values are used */
export function resolveTheme(cookieValue: string | undefined, fallback: Theme): Theme {
  const parsed = themeSchema.safeParse(cookieValue)
  return parsed.success ? parsed.data : fallback
}
