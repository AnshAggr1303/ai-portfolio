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

function emit(file, name, typeName, type, value) {
  writeFileSync(
    join(root, "generated", file),
    `// Generated from content/ by scripts/generate-content.mjs. Do not edit.\n` +
      `import type { ${typeName} } from "../app/lib/contentTypes"\n\n` +
      `export const ${name}: ${type} = ${JSON.stringify(value, null, 2)}\n`,
  )
}

mkdirSync(join(root, "generated"), { recursive: true })
emit("content.ts", "content", "Content", `Omit<Content, "knowledge">`, loaded.content)
// Server only: this holds the system prompt
emit("chat-knowledge.ts", "chatKnowledge", "ChatKnowledge", "ChatKnowledge", chat)
