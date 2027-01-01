// Shape of content/, as compiled into generated/content.ts by scripts/generate-content.mjs

import type { SectionName } from "../../portfolio.config"

export interface Profile {
  name: string
  firstName: string
  role: string
  tagline: string
  age?: number
  location: string
  email: string
  handle: string
  photo: string
  tags: string[]
  links: Record<string, string>
  bio: string
  resume: {
    description: string
    fileType: string
    lastUpdated: string
    fileSize: string
    preview: string
    file: string
  }
  availability: {
    headline: string
    timing: string[]
    location: string[]
    stackLeft: string[]
    stackRight: string[]
    skillsQuestion: string
    whatIBring: string[]
    goal: string[]
  }
}

export interface ProjectImage {
  src: string
  alt: string
  aspectRatio?: "video" | "square" | "portrait" | "auto" | "wide"
}

export interface Project {
  slug: string
  title: string
  category: "ai" | "data" | "saas"
  label: string
  icon: string
  stack: string[]
  year: string
  repo?: string
  live?: string
  media: { video?: string; poster: string; images: ProjectImage[] }
  /** Line logo for the project card, one 265 × 378 file per theme */
  art?: { dark: string; light: string }
  credits?: string
  /** Extra facts the chat should know that the card doesn't show */
  notes?: string[]
  description: string
}

export interface Role {
  title: string
  company: string
  period: string
  location: string
  summary: string
}

export interface SkillGroup {
  title: string
  icon: string
  items: { name: string; icon: string }[]
}

export interface Fun {
  title: string
  photos: { src: string; alt: string; caption?: string }[]
}

export interface QuickQuestionGroup {
  category: string
  questions: { id: string; question: string; label: string }[]
}

export interface Knowledge {
  title: string
  type: string
  /** Only embedded documents are retrieved by the chat */
  embed: boolean
  content: string
}

export interface KnowledgeChunk {
  title: string
  type: string
  content: string
  /** Absent until computed, when no saved vector matches the text */
  embedding?: number[]
}

/** What the chat knows, as compiled into generated/chat-knowledge.ts */
export interface ChatKnowledge {
  systemPrompt: string
  chunks: KnowledgeChunk[]
}

type FallbackSection= Exclude<SectionName, "more">

export interface ChatCopy {
  localFallbacks: Record<FallbackSection, string>
  fallbacks: Record<FallbackSection | "adventureFollowUp" | "workFollowUp", string>
  context: {
    skillCategories: string[]
    adventureHighlights: string[]
    availability: string
    interests: string[]
    projects: string
    skillsDefault: string
    skills: string
    funDefault: string
    fun: string
    profileDetails: string
    profile: string
    contact: string
    internshipDefault: string
    interestsDefault: string
    resume: string
  }
  elaboration: { fun: string; projects: string; skills: string }
  memory: {
    fun: {
      adventures: string[]
      highlight?: { label: string; description: string; challenges: string; experience: string }
    }
    projects: { highlight?: { label: string; description: string; duration: string; impact: string } }
    skills: { categories: string[]; favorites: string[]; expertise: string }
    profile: { status: string; location: string; experience: string }
    funQueryNote: string
    experienceQueryNote: string
  }
}

export interface Content {
  profile: Profile
  projects: Project[]
  experience: Role[]
  skills: SkillGroup[]
  fun: Fun
  quickQuestions: QuickQuestionGroup[]
  knowledge: Knowledge[]
  chat: ChatCopy
}
