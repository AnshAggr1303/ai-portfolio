// app/lib/componentContextManager.ts

import type { ComponentContext } from "../types/chat"
import { content } from "../../generated/content"

const { context, fallbacks: replies } = content.chat
const projectList = content.projects.map((p) => `- ${p.title}`).join('\n')

export class ComponentContextManager {
  static buildComponentContext(componentContext: ComponentContext): string {
    switch (componentContext.type) {
      case "projects":
        return `
Component Context: Displayed projects showcase:
${componentContext.availableProjects?.map(p => `- ${p}`).join('\n') || projectList}

User Query: "${componentContext.userQuery}"
Component Status: ${componentContext.shown ? 'Displayed successfully' : 'Tried but failed'}

PROJECT CONTEXT:
${context.projects}

Context: User saw interactive project cards with tech badges and achievements.
        `

      case "skills":
        return `
Component Context: Displayed skills matrix:
${componentContext.skillCategories?.map(s => `- ${s}`).join('\n') || context.skillsDefault}

User Query: "${componentContext.userQuery}"
Component Status: ${componentContext.shown ? 'Displayed successfully' : 'Tried but failed'}

SKILLS CONTEXT:
${context.skills}

Context: Skills section with icons, categories, and tech stack highlights.
        `

      case "fun":
        return `
Component Context: Displayed adventure gallery:
${componentContext.adventureHighlights?.map(h => `- ${h}`).join('\n') || context.funDefault}

User Query: "${componentContext.userQuery}"
Component Status: ${componentContext.shown ? 'Displayed successfully' : 'Tried but failed'}

ADVENTURE CONTEXT:
${context.fun}

Context: Fun section showing real-life adventures and crazy bits.
        `

      case "profile":
        return `
Component Context: Displayed profile details:
${context.profileDetails}

User Query: "${componentContext.userQuery}"
Component Status: ${componentContext.shown ? 'Displayed successfully' : 'Tried but failed'}

PROFILE CONTEXT:
${context.profile}

User Query: "${componentContext.userQuery}"
Component Status: ${componentContext.shown ? 'Displayed successfully' : 'Tried but failed'}

Context: User saw intro card with story, academic track, and interests.
        `

      case "contact":
        return `
Component Context: Displayed contact info:
${context.contact}

User Query: "${componentContext.userQuery}"
Component Status: ${componentContext.shown ? 'Displayed successfully' : 'Tried but failed'}

Context: User got clickable links to reach out on multiple platforms.
        `

      case "internship":
        return `
Component Context: Displayed internship availability:
${componentContext.availability ? `- Availability: ${componentContext.availability}` : context.internshipDefault}
${componentContext.interests?.map(i => `- Interest: ${i}`).join('\n') || context.interestsDefault}

User Query: "${componentContext.userQuery}"
Component Status: ${componentContext.shown ? 'Displayed successfully' : 'Tried but failed'}

Context: Shared availability and roles I’m targeting with preferred work styles.
        `

      case "resume":
        return `
Component Context: Resume download option displayed:
${context.resume}

User Query: "${componentContext.userQuery}"
Component Status: ${componentContext.shown ? 'Displayed successfully' : 'Tried but failed'}

Context: Resume card with link to downloadable PDF.
        `

      default:
        return `
Component Context: Displayed generic content for ${componentContext.type}
User Query: "${componentContext.userQuery}"
Component Status: ${componentContext.shown ? 'Displayed successfully' : 'Tried but failed'}
        `
    }
  }

  static getComponentFallbackResponse(componentContext: ComponentContext): string {
    return replies[componentContext.type as keyof typeof replies] ||
           "That was fun to show! Want to know more about me or something else?"
  }

  static getContextAwareResponse(componentContext: ComponentContext, recentQueries: string[]): string {
    const base = this.getComponentFallbackResponse(componentContext)

    if (recentQueries.some(q => /crazy|trek|adventure/i.test(q)) && componentContext.type === "fun") {
      return replies.adventureFollowUp
    }

    if (recentQueries.some(q => /philosophy|approach|work/i.test(q))) {
      return replies.workFollowUp
    }

    return base
  }
}
