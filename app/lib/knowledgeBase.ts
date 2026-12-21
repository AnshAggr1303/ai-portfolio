// app/lib/knowledgeBase.ts
//
// The text lives in content/knowledge/*.md. Server code only: don't import from a client
// component, or the system prompt ends up in the browser bundle.

import { knowledge } from "../../generated/knowledge"

/** The documents the chat retrieves from, in file-name order */
export const knowledgeBaseEntries = knowledge.filter((entry) => entry.embed)
