// app/api/chat/route.ts

import { type NextRequest, NextResponse } from "next/server"
import { parseChatRequest } from "../../lib/chatRequest"
import { demoReply } from "../../lib/demoMode"
import { ragService } from "../../lib/ragService"
import { clientIp, createMemoryRateLimitStore, type RateLimitStore } from "../../lib/rateLimit"

// Swap in a shared store here for exact limits across instances
const rateLimitStore: RateLimitStore = createMemoryRateLimitStore()

export async function POST(request: NextRequest) {
  try {
    // Checked first, so invalid requests count too and a blocked body is never read
    const limit = await rateLimitStore.hit(clientIp(request.headers))
    if (!limit.allowed) {
      return NextResponse.json(
        { error: "Too many requests" },
        { status: 429, headers: { "Retry-After": String(limit.retryAfterSeconds) } },
      )
    }

    // Reject bad input before anything reaches the model
    const parsed = await parseChatRequest(request)
    if (!parsed.ok) {
      const error = parsed.status === 413 ? "Request too large" : "Invalid request"
      return NextResponse.json({ error }, { status: parsed.status })
    }

    if (!ragService) {
      return NextResponse.json({ response: demoReply(parsed.data) })
    }

    const { message, chatHistory, componentContext, enhancedContext, intentType } = parsed.data

    // Build comprehensive context for RAG service
    let fullContext = ""
    
    // Add component context if available
    if (componentContext) {
      fullContext += `\nCOMPONENT CONTEXT:\n`
      fullContext += `Component Type: ${componentContext.type}\n`
      fullContext += `Component Shown: ${componentContext.shown}\n`
      fullContext += `User Query: "${componentContext.userQuery}"\n`
      
      if (componentContext.availableProjects) {
        fullContext += `Available Projects: ${componentContext.availableProjects.join(', ')}\n`
      }
      if (componentContext.skillCategories) {
        fullContext += `Skill Categories: ${componentContext.skillCategories.join(', ')}\n`
      }
      if (componentContext.adventureHighlights) {
        fullContext += `Adventure Highlights: ${componentContext.adventureHighlights.join(', ')}\n`
      }
    }

    // Add enhanced context
    if (enhancedContext) {
      fullContext += `\nENHANCED CONTEXT:\n${enhancedContext}\n`
    }

    // Add intent information
    if (intentType) {
      fullContext += `\nUSER INTENT: ${intentType}\n`
      
      // Add intent-specific instructions
      switch (intentType) {
        case 'elaboration':
          fullContext += `INSTRUCTION: User wants more details about the recently shown component. Provide specific, detailed information rather than showing new components.\n`
          break
        case 'philosophical':
          fullContext += `INSTRUCTION: User is asking a philosophical/opinion question. Provide thoughtful, personal responses about work philosophy, approach, beliefs, etc.\n`
          break
        case 'component':
          fullContext += `INSTRUCTION: User requested to see a specific component. This message is a follow-up after showing the component.\n`
          break
        case 'informational':
          fullContext += `INSTRUCTION: User wants general information. Use any available context to provide relevant details.\n`
          break
      }
    }

    // Pass comprehensive context to RAG service
    const response = await ragService.generateResponse(
      message,
      chatHistory,
      componentContext,
      fullContext,
      intentType
    )

    return NextResponse.json({ response })
  } catch (error) {
    // Name only: the message of a parse error can quote the request body
    console.error("Error in chat API:", error instanceof Error ? error.name : "unknown")
    return NextResponse.json({ error: "Internal server error" }, { status: 500 })
  }
}