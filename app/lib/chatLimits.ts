// app/lib/chatLimits.ts
// Size caps for /api/chat, shared by the browser and the route so the app's own client
// can never send something the server rejects.

export const MAX_MESSAGE_CHARS = 1000
export const MAX_HISTORY_MESSAGES = 20
// Assistant replies can be longer than a user message, so history gets more room
export const MAX_HISTORY_CONTENT_CHARS = 4000
export const MAX_ENHANCED_CONTEXT_CHARS = 6000
export const MAX_BODY_BYTES = 128 * 1024

// The client only needs the last few turns to keep the prompt small
const SENT_HISTORY_MESSAGES = 6

export const toHistoryPayload = (messages: { role: "user" | "assistant"; content: string }[]) =>
  messages.slice(-SENT_HISTORY_MESSAGES).map(({ role, content }) => ({
    role,
    content: content.slice(0, MAX_HISTORY_CONTENT_CHARS),
  }))
