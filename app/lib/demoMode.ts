// app/lib/demoMode.ts
// What /api/chat answers while the site has no Gemini key.

import { ComponentContextManager } from "./componentContextManager"
import type { ChatRequest } from "./chatRequest"

export const DEMO_MESSAGE =
  "👋 **This is a demo for now.** No AI key is set up yet, so I can't answer open questions. " +
  "You can still explore the cards: try **Projects**, **Skills** or **Contact**.\n\n" +
  "Is this your site? Add `GEMINI_API_KEY_1` to its environment variables and redeploy."

export function demoReply({ componentContext, intentType }: ChatRequest): string {
  // A card that was just shown keeps its written line; repeating the notice under each is noise
  if (componentContext && intentType === "component") {
    return ComponentContextManager.getComponentFallbackResponse(componentContext)
  }
  return DEMO_MESSAGE
}
