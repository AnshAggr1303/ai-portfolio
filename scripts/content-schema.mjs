// What each file in content/ may contain. Mirrors app/lib/contentTypes.ts.
// Objects are strict so that a misspelt optional field is reported instead of silently dropped.
import { z } from "zod"

const object = (shape) => z.object(shape).strict()
const text = z.string().min(1)
const list = z.array(text)

export const profile = object({
  name: text,
  firstName: text,
  role: text,
  tagline: text,
  age: z.number().int().positive().optional(),
  location: text,
  email: text,
  handle: text,
  photo: text,
  tags: list,
  links: z.record(text),
  resume: object({
    description: text,
    fileType: text,
    lastUpdated: text,
    fileSize: text,
    preview: text,
    file: text,
  }),
  availability: object({
    headline: text,
    timing: list,
    location: list,
    stackLeft: list,
    stackRight: list,
    skillsQuestion: text,
    whatIBring: list,
    goal: list,
  }),
})

export const project = object({
  slug: text,
  title: text,
  category: z.enum(["ai", "data", "saas"]),
  label: text,
  icon: text,
  stack: list,
  year: z.union([text, z.number().int()]),
  repo: text.optional(),
  live: text.optional(),
  media: object({
    video: text.optional(),
    poster: text,
    images: z.array(
      object({
        src: text,
        alt: text,
        aspectRatio: z.enum(["video", "square", "portrait", "auto", "wide"]).optional(),
      }),
    ),
  }),
  // The card's line logo, one file per theme
  art: object({ dark: text, light: text }).optional(),
  credits: text.optional(),
  notes: list.optional(),
})

export const experience = object({
  roles: z.array(object({ title: text, company: text, period: text, location: text, summary: text })),
})

export const skills = object({
  groups: z.array(object({ title: text, icon: text, items: z.array(object({ name: text, icon: text })) })),
})

export const fun = object({
  title: text,
  photos: z.array(object({ src: text, alt: text, caption: text.optional() })),
})

export const quickQuestions = object({
  groups: z.array(object({ category: text, questions: z.array(object({ id: text, question: text, label: text })) })),
})

export const knowledge = object({ title: text, type: text, embed: z.boolean().optional() })

// One line per section that has its own card
const perSection = {
  profile: text,
  projects: text,
  skills: text,
  contact: text,
  resume: text,
  fun: text,
  internship: text,
}

export const chat = object({
  localFallbacks: object(perSection),
  fallbacks: object({ ...perSection, adventureFollowUp: text, workFollowUp: text }),
  context: object({
    skillCategories: list,
    adventureHighlights: list,
    availability: text,
    interests: list,
    projects: text,
    skillsDefault: text,
    skills: text,
    funDefault: text,
    fun: text,
    profileDetails: text,
    profile: text,
    contact: text,
    internshipDefault: text,
    interestsDefault: text,
    resume: text,
  }),
  elaboration: object({ fun: text, projects: text, skills: text }),
  memory: object({
    fun: object({
      adventures: list,
      highlight: object({ label: text, description: text, challenges: text, experience: text }).optional(),
    }),
    projects: object({
      highlight: object({ label: text, description: text, duration: text, impact: text }).optional(),
    }),
    skills: object({ categories: list, favorites: list, expertise: text }),
    profile: object({ status: text, location: text, experience: text }),
    funQueryNote: text,
    experienceQueryNote: text,
  }),
})
