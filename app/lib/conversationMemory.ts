// app/lib/conversationMemory.ts

import type { Message } from "../types/chat"
import type { ComponentType } from "./messageProcessor"
import { content } from "../../generated/content"

const remembered = content.chat.memory

// The subset of COMPONENT_DATA fields that buildContextString reads
interface ComponentData {
  adventures?: string[]
  featured?: string[]
  categories?: string[]
  favorites?: string[]
  expertise?: string
  highlights?: Record<string, { description?: string; experience?: string; challenges?: string }>
  details?: Record<string, { description?: string; impact?: string; duration?: string }>
}

interface ComponentMemory {
  type: ComponentType
  data: ComponentData
  shownAt: Date
  userQuery: string
}

interface ConversationContext {
  shownComponents: Map<ComponentType, ComponentMemory>
  lastComponent?: ComponentMemory
  conversationFlow: string[]
}

export class ConversationMemory {
  private static context: ConversationContext = {
    shownComponents: new Map(),
    conversationFlow: []
  }

  // What gets recalled about each component, from content/chat.yml
  private static COMPONENT_DATA = {
    fun: remembered.fun,
    projects: {
      featured: content.projects.map((p) => p.title),
      details: remembered.projects.details
    },
    skills: remembered.skills
  }

  static updateComponentMemory(message: Message): void {
    if (message.role === 'assistant' && message.type && message.componentContext?.shown) {
      const componentMemory: ComponentMemory = {
        type: message.type,
        data: this.getComponentData(message.type),
        shownAt: message.timestamp,
        userQuery: message.componentContext.userQuery
      }

      this.context.shownComponents.set(message.type, componentMemory)
      this.context.lastComponent = componentMemory
      this.context.conversationFlow.push(`shown_${message.type}`)

      console.log("💾 Updated component memory:", message.type)
    }

    if (message.role === 'user') {
      this.context.conversationFlow.push(`query_${message.content.slice(0, 20)}`)
    }
  }

  static getRecentComponentContext(): ComponentMemory | null {
    return this.context.lastComponent || null
  }

  static getComponentContext(componentType: ComponentType): ComponentMemory | null {
    return this.context.shownComponents.get(componentType) || null
  }

  static buildContextString(componentType?: ComponentType): string {
    if (!componentType) {
      const recent = this.getRecentComponentContext()
      if (!recent) return ""
      componentType = recent.type
    }

    const memory = this.getComponentContext(componentType)
    if (!memory) return ""

    const data = memory.data
    let contextString = `\nRECENT COMPONENT CONTEXT:\n`
    contextString += `Component: ${componentType} (shown for query: "${memory.userQuery}")\n`
    contextString += `Shown at: ${memory.shownAt.toLocaleString()}\n`

    switch (componentType) {
      case 'fun':
        contextString += `\nADVENTURE DETAILS AVAILABLE:\n`
        contextString += `- Adventures: ${data.adventures?.join(', ')}\n`
        if (data.highlights?.kedarnath) {
          contextString += `- Kedarnath Trek Details: ${data.highlights.kedarnath.description}\n`
          contextString += `- Experience: ${data.highlights.kedarnath.experience}\n`
          contextString += `- Challenges: ${data.highlights.kedarnath.challenges}\n`
        }
        break

      case 'projects':
        contextString += `\nPROJECT DETAILS AVAILABLE:\n`
        contextString += `- Featured Projects: ${data.featured?.join(', ')}\n`
        if (data.details?.study_buddy) {
          contextString += `- Study Buddy: ${data.details.study_buddy.description}\n`
          contextString += `- Impact: ${data.details.study_buddy.impact}\n`
          contextString += `- Duration: ${data.details.study_buddy.duration}\n`
        }
        break

      case 'skills':
        contextString += `\nSKILLS DETAILS AVAILABLE:\n`
        contextString += `- Categories: ${data.categories?.join(', ')}\n`
        contextString += `- Favorites: ${data.favorites?.join(', ')}\n`
        contextString += `- Expertise Note: ${data.expertise}\n`
        break

      case 'profile':
        contextString += `\nPROFILE CONTEXT:\n`
        contextString += `- Current Status: ${remembered.profile.status}\n`
        contextString += `- Location: ${remembered.profile.location}\n`
        contextString += `- Experience: ${remembered.profile.experience}\n`
        break

      default:
        contextString += `- Component data available for elaboration\n`
    }

    return contextString
  }

  static hasRecentComponent(componentType: ComponentType, withinMinutes: number = 5): boolean {
    const memory = this.getComponentContext(componentType)
    if (!memory) return false

    const timeDiff = Date.now() - memory.shownAt.getTime()
    return timeDiff <= (withinMinutes * 60 * 1000)
  }

  static getConversationFlow(): string[] {
    return [...this.context.conversationFlow]
  }

  static clearMemory(): void {
    this.context = {
      shownComponents: new Map(),
      conversationFlow: []
    }
    console.log("🧹 Conversation memory cleared")
  }

  private static getComponentData(componentType: ComponentType): ComponentData {
    return (this.COMPONENT_DATA as Record<string, ComponentData>)[componentType] || {}
  }

  static getEnhancedContext(query: string, componentType?: ComponentType): string {
    let context = ""
    
    if (componentType) {
      context += this.buildContextString(componentType)
    }

    if (/craziest|crazy|adventure/i.test(query) && this.hasRecentComponent('fun')) {
      context += `\nQUERY CONTEXT: ${remembered.funQueryNote}\n`
    }

    if (/work philosophy|approach/i.test(query)) {
      context += `\nQUERY CONTEXT: User is asking about work philosophy/approach - this is a philosophical question, not a request to see projects.\n`
    }

    if (/professional experience/i.test(query)) {
      context += `\nQUERY CONTEXT: User wants details about professional experience - should focus on hackathons, achievements, and experience narrative rather than just showing profile.\n`
    }

    return context
  }
}
