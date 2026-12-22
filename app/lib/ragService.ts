/* eslint-disable @typescript-eslint/no-explicit-any */
// app/lib/ragService.ts
import { GoogleGenerativeAI } from "@google/generative-ai"
import { v4 as uuidv4 } from "uuid"

// Import all the separated modules
import {
  Document,
  ChatMessage,
  ComponentContext
} from "./types"
import type { ComponentType } from "./messageProcessor"
import { APIKeyManager, hasApiKey } from "./apiKeyManager"
import { ComponentContextManager } from "./componentContextManager"
import { knowledgeBaseEntries, systemPrompt } from "./knowledgeBase"
import type { ChatKnowledge } from "./contentTypes"
import { content } from "../../generated/content"
import {
  GEMINI_CHAT_MODEL,
  GEMINI_EMBEDDING_MODEL,
  GEMINI_COMPONENT_FOLLOWUP_CONFIG,
  GEMINI_RAG_RESPONSE_CONFIG,
} from "./geminiModels"

export class RAGService {
  private documents: Document[] = []
  private embeddingModel: any
  private generativeModel: any
  private apiKeyManager: APIKeyManager

  // One AI-personalized component follow-up is generated and cached per component TYPE
  // on this RAGService singleton, so it's shared across every visitor hitting this warm
  // server process instead of being regenerated per request. followUpPriming guards
  // against concurrent requests for the same type each kicking off their own Gemini call.
  private followUpCache: Map<ComponentType, string> = new Map()
  private followUpPriming: Set<ComponentType> = new Set()

  // Set while missing embeddings are being computed, so concurrent requests share one call
  private embedding: Promise<void> | undefined
  private systemPrompt: string

  constructor(knowledge: ChatKnowledge = { systemPrompt, chunks: knowledgeBaseEntries }) {
    this.apiKeyManager = new APIKeyManager()
    this.initializeModels()
    this.systemPrompt = knowledge.systemPrompt
    this.documents = knowledge.chunks.map((chunk) => ({
      id: uuidv4(),
      content: chunk.content,
      metadata: {
        title: chunk.title,
        type: chunk.type,
        timestamp: Date.now(),
      },
      embedding: chunk.embedding,
    }))
  }

  private initializeModels() {
    // Start with first available key
    const firstKey = this.apiKeyManager.getHealthyKey()
    if (!firstKey) {
      throw new Error('No healthy API keys available')
    }

    const genAI = new GoogleGenerativeAI(firstKey.key)
    this.embeddingModel = genAI.getGenerativeModel({ model: GEMINI_EMBEDDING_MODEL })
    this.generativeModel = genAI.getGenerativeModel({ model: GEMINI_CHAT_MODEL })
  }

  // Embeds, in one batch call, whatever the build had no saved vector for. Done on the first
  // question rather than at startup, then kept for the life of the process. A failure is
  // retried on the next question; meanwhile the documents that have vectors still work.
  private async embedMissingDocuments(): Promise<void> {
    const missing = this.documents.filter((doc) => !doc.embedding)
    if (missing.length === 0) return

    this.embedding ??= this.apiKeyManager
      .executeWithRetry(async (genAI) => {
        const model = genAI.getGenerativeModel({ model: GEMINI_EMBEDDING_MODEL })
        return await model.batchEmbedContents({
          requests: missing.map((doc) => ({ content: { role: "user", parts: [{ text: doc.content }] } })),
        })
      })
      .then(({ embeddings }) => {
        missing.forEach((doc, i) => {
          doc.embedding = embeddings[i].values
        })
      })
      .catch((error) => {
        console.error("Error embedding knowledge base:", error)
      })
      .finally(() => {
        this.embedding = undefined
      })

    await this.embedding
  }

  private cosineSimilarity(a: number[], b: number[]): number {
    const dotProduct = a.reduce((sum, val, i) => sum + val * b[i], 0)
    const magnitudeA = Math.sqrt(a.reduce((sum, val) => sum + val * val, 0))
    const magnitudeB = Math.sqrt(b.reduce((sum, val) => sum + val * val, 0))
    return dotProduct / (magnitudeA * magnitudeB)
  }

  private async retrieveRelevantDocuments(query: string, topK = 3): Promise<Document[]> {
    try {
      await this.embedMissingDocuments()

      // Generate query embedding using multi-key system
      const result = await this.apiKeyManager.executeWithRetry(async (genAI) => {
        const embeddingModel = genAI.getGenerativeModel({ model: GEMINI_EMBEDDING_MODEL })
        return await embeddingModel.embedContent(query)
      })

      const queryEmbedding = result.embedding.values

      // Calculate similarities and get top-k documents
      const similarities = this.documents
        .filter((doc) => doc.embedding)
        .map((doc) => ({
          document: doc,
          similarity: this.cosineSimilarity(queryEmbedding, doc.embedding!),
        }))
        .sort((a, b) => b.similarity - a.similarity)
        .slice(0, topK)

      return similarities.map((s) => s.document)
    } catch (error) {
      console.error("Error retrieving documents:", error)
      return []
    }
  }

  // Generate component-specific follow-up responses. Always returns fast: the cached
  // AI-personalized line for this component type if one exists yet, otherwise the
  // hand-written fallback -- never blocks the request on a Gemini call. If nothing is
  // cached yet, priming is kicked off in the background for next time.
  async generateComponentFollowUp(componentContext: ComponentContext, chatHistory: ChatMessage[] = []): Promise<string> {
    const cached = this.followUpCache.get(componentContext.type)
    if (cached) {
      return cached
    }

    this.primeFollowUpCache(componentContext, chatHistory)
    return ComponentContextManager.getComponentFallbackResponse(componentContext)
  }

  // Fire-and-forget: generates the AI-personalized follow-up for this component type and
  // caches it for every subsequent request, guarded so concurrent requests for the same
  // type don't each trigger their own Gemini call.
  private primeFollowUpCache(componentContext: ComponentContext, chatHistory: ChatMessage[]): void {
    const type = componentContext.type

    if (this.followUpCache.has(type) || this.followUpPriming.has(type)) {
      return
    }

    this.followUpPriming.add(type)

    this.buildComponentFollowUpText(componentContext, chatHistory)
      .then((text) => {
        if (text) {
          this.followUpCache.set(type, text)
        }
      })
      .catch((error) => {
        console.error("Error priming component follow-up cache:", error)
      })
      .finally(() => {
        this.followUpPriming.delete(type)
      })
  }

  private async buildComponentFollowUpText(componentContext: ComponentContext, chatHistory: ChatMessage[]): Promise<string> {
    // Build component-specific context
    const contextPrompt = ComponentContextManager.buildComponentContext(componentContext)

    // Retrieve relevant documents based on component type
    const relevantDocs = await this.retrieveRelevantDocuments(
      `${componentContext.type} ${componentContext.userQuery}`,
      3
    )

    // Add document context
    const docContext = relevantDocs
      .map((doc) => `[${doc.metadata.title}]: ${doc.content}`)
      .join("\n\n")

    // Prepare chat history
    const historyContext = chatHistory
      .slice(-3)
      .map((msg) => `${msg.role}: ${msg.content}`)
      .join("\n")

    // Create enhanced prompt for component follow-up
    const prompt = `
${contextPrompt}

Relevant Knowledge Base:
${docContext}

Recent Conversation:
${historyContext}

Instructions:
- You just showed your ${componentContext.type} component to the user
- Generate a personalized, engaging follow-up response as ${content.profile.firstName}
- Reference specific items that were shown in the component
- Add personal commentary, stories, or fun facts about the displayed content
- Keep it casual, friendly, and conversational
- Always end with an engaging question to continue the conversation
- Use **bold text** for emphasis
- Keep response to 2-3 sentences max
- Show genuine enthusiasm about your work
- Only state facts, numbers, or specifics explicitly present in the context above. If something isn't directly stated, speak about it in general terms rather than inventing detail -- never fabricate specifics about organizations, events, or achievements not mentioned in the source material
- Match your tone to the strength of what you're actually asserting: don't open with confident affirmations when the claim that follows is partial or indirect
      `

    // Generate response using multi-key system
    const result = await this.apiKeyManager.executeWithRetry(async (genAI) => {
      const generativeModel = genAI.getGenerativeModel({
        model: GEMINI_CHAT_MODEL,
        systemInstruction: this.systemPrompt,
        generationConfig: GEMINI_COMPONENT_FOLLOWUP_CONFIG,
      })
      return await generativeModel.generateContent(prompt)
    })

    return result.response.text()
  }

  // ENHANCED: Generate response with full context support
  async generateResponse(
    query: string, 
    chatHistory: ChatMessage[] = [], 
    componentContext?: ComponentContext,
    enhancedContext?: string,
    intentType?: string
  ): Promise<string> {
    try {
      // The cached component follow-up ignores the query entirely, so it may only answer
      // the message that just showed the component (intent "component"). componentContext
      // can be attached from stale conversation memory on any message (handleRAGResponse
      // always sends the last-shown component), so its presence alone must never
      // short-circuit a fresh informational/philosophical question, an elaboration request
      // (which wants real detail, not the canned line), or one with no intent at all.
      if (componentContext && intentType === "component") {
        return await this.generateComponentFollowUp(componentContext, chatHistory)
      }

      // Regular RAG response for general queries with enhanced context
      return await this.generateRegularResponse(query, chatHistory, enhancedContext)
    } catch (error) {
      console.error("Error generating response:", error)
      return "Yo! Something went wrong on my end. Mind trying again? 🤖"
    }
  }

  // Enhanced regular RAG response method with context support
  private async generateRegularResponse(
    query: string, 
    chatHistory: ChatMessage[] = [], 
    enhancedContext?: string
  ): Promise<string> {
    try {
      // Retrieve relevant context
      const relevantDocs = await this.retrieveRelevantDocuments(query, 4)

      // Prepare context from retrieved documents
      const context = relevantDocs.map((doc) => `[${doc.metadata.title}]: ${doc.content}`).join("\n\n")

      // Prepare chat history for context
      const historyContext = chatHistory
        .slice(-4) // Keep last 4 messages for context
        .map((msg) => `${msg.role}: ${msg.content}`)
        .join("\n")

      // Create enhanced prompt with all available context
      let prompt = `
Context from knowledge base:
${context}

Recent conversation:
${historyContext}
`

      // Add enhanced context if available
      if (enhancedContext) {
        prompt += `\nAdditional Context:\n${enhancedContext}\n`
      }

      prompt += `
Current question: ${query}

Instructions:
- Respond as ${content.profile.name} based on the context above
- Keep it casual, fun, and personal
- If the question is about philosophy, approach, goals, experience, or education, use the detailed info from the knowledge base
- If there's enhanced context about recently shown components, reference that information appropriately
- For elaboration requests about components (like "craziest thing" after fun component), provide specific detailed stories
- For philosophical questions (like "work philosophy"), give thoughtful personal responses
- Keep your answer under 150 words, even if the question asks for exhaustive detail -- pick the most interesting points and offer to go deeper
- Always end with a short follow-up question to keep the conversation going
- Use emojis sparingly but effectively
- Use **bold text** for emphasis instead of *asterisks*
- Only state facts, numbers, or specifics explicitly present in the context above. If something isn't directly stated, speak about it in general terms rather than inventing detail -- never fabricate specifics about organizations, events, or achievements not mentioned in the source material
- Match your tone to the strength of what you're actually asserting: don't open with confident affirmations ("Yeah, definitely!", "Absolutely!") when the claim that follows is partial or indirect
- If you don't know something specific, just say so honestly
- Keep responses conversational and engaging
      `

      // Generate response using multi-key system
      const result = await this.apiKeyManager.executeWithRetry(async (genAI) => {
        const generativeModel = genAI.getGenerativeModel({
          model: GEMINI_CHAT_MODEL,
          systemInstruction: this.systemPrompt,
          generationConfig: GEMINI_RAG_RESPONSE_CONFIG,
        })
        return await generativeModel.generateContent(prompt)
      })

      return result.response.text()
    } catch (error) {
      console.error("Error generating regular response:", error)
      return "Yo! Something went wrong on my end. Mind trying again? 🤖"
    }
  }

  // Utility methods for monitoring
  getDocumentCount(): number {
    return this.documents.length
  }

  getKeyStats() {
    return this.apiKeyManager.getKeyStats()
  }

  getHealthyKeyCount(): number {
    return this.apiKeyManager.getHealthyKeyCount()
  }
}

// Singleton instance, or null in demo mode (no key configured)
export const ragService = hasApiKey() ? new RAGService() : null