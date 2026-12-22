import { Briefcase, Laugh, Layers, PartyPopper, User2, MoreHorizontal } from "lucide-react"
import config from "../../portfolio.config"
import { content } from "../../generated/content"

/* ---------- Updated quick-question data with more specific prompts ---------- */
export const questions = {
  Me: "Show me your profile",
  Projects: "Show me your projects",
  Skills: "Show me your skills",
  Fun: "Show me your adventure photos",
  Contact: "Show me your contact details",
  More: "Show me more options",
} as const

/* ---------- More drawer groups come from content/quick-questions.yml ---------- */
export const moreQuestions = content.quickQuestions

/* ---------- Apple-inspired color palette and refined category buttons ---------- */
export const categoryButtons = (
  [
    {
      key: "Me",
      section: "profile",
      color: "#007AFF", // Apple Blue
      icon: User2,
      label: "About Me",
      prompt: questions.Me,
    },
    {
      key: "Projects",
      section: "projects",
      color: "#34C759", // Apple Green
      icon: Briefcase,
      label: "Projects",
      prompt: questions.Projects,
    },
    {
      key: "Skills",
      section: "skills",
      color: "#5856D6", // Apple Purple
      icon: Layers,
      label: "Skills",
      prompt: questions.Skills,
    },
    {
      key: "Fun",
      section: "fun",
      color: "#FF2D92", // Apple Pink
      icon: PartyPopper,
      label: "Fun Facts",
      prompt: questions.Fun,
    },
    {
      key: "Contact",
      section: "contact",
      color: "#FF9500", // Apple Orange
      icon: Laugh,
      label: "Contact",
      prompt: questions.Contact,
    },
    {
      key: "More",
      section: "more",
      color: "#8E8E93", // Apple Gray
      icon: MoreHorizontal,
      label: "More",
      prompt: questions.More,
    },
  ] as const
).filter(({ section }) => config.sections[section])
