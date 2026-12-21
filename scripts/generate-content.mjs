// Compiles content/ into generated/*.ts so both browser and server code can import it
// without reading files at run time. Runs on install, dev, build and test.
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"
import { parse } from "yaml"

const root = join(dirname(fileURLToPath(import.meta.url)), "..")
const read = (path) => readFileSync(join(root, "content", path), "utf8").replace(/\r\n/g, "\n")

// The body is returned untouched: knowledge text is hashed, so every byte counts
function markdown(path) {
  const match = /^---\n([\s\S]*?)\n---\n([\s\S]*)$/.exec(read(path))
  if (!match) throw new Error(`content/${path} needs front matter between two --- lines`)
  return { data: parse(match[1]) ?? {}, body: match[2] }
}

const markdownFiles = (dir) =>
  readdirSync(join(root, "content", dir))
    .filter((name) => name.endsWith(".md"))
    .sort()
    .map((name) => `${dir}/${name}`)

function required(path, data, keys) {
  const missing = keys.filter((key) => data[key] === undefined || data[key] === null)
  if (missing.length) throw new Error(`content/${path} is missing: ${missing.join(", ")}`)
  return data
}

const profileFile = markdown("profile.md")
const profile = {
  ...required("profile.md", profileFile.data, [
    "name", "firstName", "role", "tagline", "location", "email", "handle", "photo", "tags", "links", "resume", "availability",
  ]),
  bio: profileFile.body.trim(),
}

const projects = markdownFiles("projects").map((path) => {
  const { data, body } = markdown(path)
  required(path, data, ["slug", "title", "category", "label", "icon", "stack", "year", "media"])
  if (!["ai", "data", "saas"].includes(data.category)) {
    throw new Error(`content/${path}: category must be ai, data or saas`)
  }
  return { ...data, year: String(data.year), description: body.trim() }
})

const content = {
  profile,
  projects,
  experience: markdown("experience.md").data.roles ?? [],
  skills: parse(read("skills.yml")).groups,
  fun: required("fun.md", markdown("fun.md").data, ["title", "photos"]),
  quickQuestions: parse(read("quick-questions.yml")).groups,
  chat: parse(read("chat.yml")),
}

const knowledge = markdownFiles("knowledge").map((path) => {
  const { data, body } = markdown(path)
  required(path, data, ["title", "type"])
  return { title: data.title, type: data.type, embed: data.embed !== false, content: body }
})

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
