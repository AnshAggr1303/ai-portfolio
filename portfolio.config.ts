// Site settings. The words and pictures about you live in content/.

export type SectionName =
  | "profile"
  | "projects"
  | "skills"
  | "contact"
  | "resume"
  | "fun"
  | "internship"
  | "more"

export interface PortfolioConfig {
  /** Browser tab title. Leave unset to use "<your name> - AI Portfolio" from content/profile.md */
  siteTitle?: string
  repoUrl: string
  accentPreset: "blue"
  logo: { light: string; dark: string }
  /** Set a section to false to hide its buttons and stop the chat showing its card */
  sections: Record<SectionName, boolean>
}

const config: PortfolioConfig = {
  repoUrl: "https://github.com/AnshAggr1303/ai-portfolio",
  accentPreset: "blue",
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
