import type { Message } from "../types/chat"

// docs/design-spec.md: "Glass on 4 to 6 focal elements per page at most". Replies stay mounted,
// so only the newest projects reply may use glass.
export function latestProjectsId(messages: Pick<Message, "id" | "type">[]) {
  const replies = messages.filter((message) => message.type === "projects")
  return replies[replies.length - 1]?.id
}
