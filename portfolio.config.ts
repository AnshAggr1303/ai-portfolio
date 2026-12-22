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
  siteTitle: string
  siteDescription: string
  repoUrl: string
  accentPreset: "blue"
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
    // The current light landing page still uses this remote picture
    light:
      "https://hebbkx1anhila5yf.public.blob.vercel-storage.com/vecteezy_avengers-logo-vector-avengers-icon-free-vector_19136349.jpg-jQ2Z7mP0WosUinWFiVSbqQ00PCOhHH.jpeg",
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
