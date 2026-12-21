// app/lib/chatRequest.ts
// Server-side validation of the /api/chat body. Everything here ends up in a model prompt,
// so every field is typed and bounded before it gets that far.

import { z } from "zod"
import {
  MAX_BODY_BYTES,
  MAX_ENHANCED_CONTEXT_CHARS,
  MAX_HISTORY_CONTENT_CHARS,
  MAX_HISTORY_MESSAGES,
  MAX_MESSAGE_CHARS,
} from "./chatLimits"

const shortList = z.array(z.string().max(200)).max(20).optional()

const chatRequestSchema = z.object({
  message: z
    .string()
    .max(MAX_MESSAGE_CHARS)
    .refine((value) => value.trim().length > 0),
  chatHistory: z
    .array(
      z.object({
        role: z.enum(["user", "assistant"]),
        content: z.string().max(MAX_HISTORY_CONTENT_CHARS),
      }),
    )
    .max(MAX_HISTORY_MESSAGES)
    .default([]),
  componentContext: z
    .object({
      type: z.enum(["profile", "projects", "skills", "contact", "resume", "fun", "more", "internship"]),
      shown: z.boolean(),
      userQuery: z.string().max(MAX_MESSAGE_CHARS),
      availableProjects: shortList,
      skillCategories: shortList,
      adventureHighlights: shortList,
      availability: z.string().max(200).optional(),
      interests: shortList,
    })
    .optional(),
  enhancedContext: z.string().max(MAX_ENHANCED_CONTEXT_CHARS).optional(),
  intentType: z.enum(["component", "elaboration", "philosophical", "informational"]).optional(),
})

export type ChatRequest = z.infer<typeof chatRequestSchema>

type ParseResult = { ok: true; data: ChatRequest } | { ok: false; status: 400 | 413 }

// Reads the body chunk by chunk so an oversized one is dropped without being buffered whole.
// Returns null once the limit is passed.
async function readLimitedText(request: Request): Promise<string | null> {
  if (!request.body) return ""

  const reader = request.body.getReader()
  const decoder = new TextDecoder()
  let text = ""
  let bytes = 0

  for (;;) {
    const { done, value } = await reader.read()
    if (done) return text + decoder.decode()

    bytes += value.byteLength
    if (bytes > MAX_BODY_BYTES) {
      await reader.cancel()
      return null
    }
    text += decoder.decode(value, { stream: true })
  }
}

export async function parseChatRequest(request: Request): Promise<ParseResult> {
  const text = await readLimitedText(request)
  if (text === null) return { ok: false, status: 413 }

  let body: unknown
  try {
    body = JSON.parse(text)
  } catch {
    return { ok: false, status: 400 }
  }

  const result = chatRequestSchema.safeParse(body)
  if (result.success) return { ok: true, data: result.data }

  const tooBig = result.error.issues.some((issue) => issue.code === z.ZodIssueCode.too_big)
  return { ok: false, status: tooBig ? 413 : 400 }
}
