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

/** The colours behind each name are in app/globals.css */
export type AccentPreset = "blue" | "violet" | "teal"

export interface PortfolioConfig {
  siteTitle: string
  siteDescription: string
  repoUrl: string
  /** Colour of links, your chat bubbles and the main buttons: "blue", "violet" or "teal" */
  accentPreset: AccentPreset
  logo: { light: string; dark: string }
  /** Set a section to false to hide its buttons and stop the chat showing its card */
  sections: Record<SectionName, boolean>
}

const config: PortfolioConfig = {
  siteTitle: "Ansh Agrawal - AI Portfolio",
  siteDescription: "Full-stack developer and AI enthusiast building innovative solutions",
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
