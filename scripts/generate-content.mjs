// Compiles content/ into generated/*.ts so both browser and server code can import it
// without reading files at run time. Runs on install, dev, build and test.
import { mkdirSync, writeFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"
import { loadContent } from "./load-content.mjs"

const root = join(dirname(fileURLToPath(import.meta.url)), "..")
const { content, knowledge } = loadContent(join(root, "content"))

function emit(file, name, type, value) {
  writeFileSync(
    join(root, "generated", file),
    `// Generated from content/ by scripts/generate-content.mjs. Do not edit.\n` +
      `import type { Content } from "../app/lib/contentTypes"\n\n` +
      `export const ${name}: ${type} = ${JSON.stringify(value, null, 2)}\n`,
  )
}

mkdirSync(join(root, "generated"), { recursive: true })
emit("content.ts", "content", `Omit<Content, "knowledge">`, content)
emit("knowledge.ts", "knowledge", `Content["knowledge"]`, knowledge)
