// app/lib/knowledgeBase.ts
//
// Built from content/ by scripts/build-chat-knowledge.mjs. Server code only: don't import from a
// client component, or the system prompt ends up in the browser bundle.

import { chatKnowledge } from "../../generated/chat-knowledge"

export const systemPrompt = chatKnowledge.systemPrompt

/** The documents the chat retrieves from. Some may arrive without an embedding. */
export const knowledgeBaseEntries = chatKnowledge.chunks
