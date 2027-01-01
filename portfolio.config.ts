// Site settings. The words and pictures about you live in content/.
import type { Theme } from "./app/lib/theme"

export type SectionName =
  | "profile"
  | "projects"
  | "skills"
  | "contact"
  | "resume"
  | "fun"
  | "internship"
  | "more"

/** The colours behind each name are in app/globals.css */
export type AccentPreset = "blue" | "violet" | "teal"

export interface PortfolioConfig {
  /** Browser tab title. Leave unset to use "<your name> - AI Portfolio" from content/profile.md */
  siteTitle?: string
  /** Where this portfolio is live. The README's "Live demo" link should match it */
  siteUrl?: string
  repoUrl: string
  /** Colour of links, your chat bubbles and the main buttons: "blue", "violet" or "teal" */
  accentPreset: AccentPreset
  /** What a first-time visitor sees: "light" or "dark". A visitor's own choice is kept in a cookie */
  defaultTheme: Theme
  logo: { light: string; dark: string }
  /** Set a section to false to hide its buttons and stop the chat showing its card */
  sections: Record<SectionName, boolean>
}

const config: PortfolioConfig = {
  siteUrl: "https://anshagrawal.netlify.app",
  repoUrl: "https://github.com/AnshAggr1303/ai-portfolio",
  accentPreset: "blue",
  defaultTheme: "dark",
  logo: {
    light: "/brand/logo-black.webp",
    dark: "/brand/logo-white.webp",
  },
  sections: {
    profile: true,
    projects: true,
    skills: true,
    contact: true,
    resume: true,
    fun: true,
    internship: true,
    more: true,
  },
}

export default config
