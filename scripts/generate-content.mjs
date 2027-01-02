// Compiles content/ into generated/*.ts so both browser and server code can import it
// without reading files at run time. Runs on install, dev, build and test.
import { mkdirSync, writeFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"
import { buildChatKnowledge, readEmbeddings } from "./build-chat-knowledge.mjs"
import { loadContent } from "./load-content.mjs"

const root = join(dirname(fileURLToPath(import.meta.url)), "..")
const loaded = loadContent(join(root, "content"))
const chat = buildChatKnowledge(loaded, readEmbeddings(join(root, "content/knowledge.embeddings.json")))

function emit(file, name, typeName, type, value, imports = "") {
  writeFileSync(
    join(root, "generated", file),
    `// Generated from content/ by scripts/generate-content.mjs. Do not edit.\n` +
      `import type { ${typeName} } from "../app/lib/contentTypes"\n${imports}\n` +
      `export const ${name}: ${type} = ${value}\n`,
  )
}

const json = (value) => JSON.stringify(value, null, 2)

mkdirSync(join(root, "generated"), { recursive: true })
// The profile has a file of its own so that the landing page, which needs only that, is not sent the
// rest. content.profile is the same object.
const { profile, ...rest } = loaded.content
emit("profile.ts", "profile", "Content", `Content["profile"]`, json(profile))
emit(
  "content.ts",
  "content",
  "Content",
  `Omit<Content, "knowledge">`,
  json(rest).replace("{", "{\n  profile,"),
  `import { profile } from "./profile"\n`,
)
// Server only: this holds the system prompt
emit("chat-knowledge.ts", "chatKnowledge", "ChatKnowledge", "ChatKnowledge", json(chat))
