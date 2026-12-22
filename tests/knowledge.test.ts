import assert from "node:assert/strict"
import { createHash } from "node:crypto"
import { cpSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { after, before, mock, test } from "node:test"
import { GoogleGenerativeAI } from "@google/generative-ai"
import { buildChatKnowledge, readEmbeddings } from "../scripts/build-chat-knowledge.mjs"
import { loadContent } from "../scripts/load-content.mjs"

// A copy of the repo's content that the tests are free to edit
const dir = mkdtempSync(join(tmpdir(), "knowledge-"))
cpSync(join(process.cwd(), "content"), dir, { recursive: true })
after(() => rmSync(dir, { recursive: true, force: true }))

function edit(file: string, from: RegExp, to: string) {
  const path = join(dir, file)
  writeFileSync(path, readFileSync(path, "utf8").replace(from, to))
}

const build = (embeddings?: Map<string, number[]>) => buildChatKnowledge(loadContent(dir), embeddings)

// Stand-ins for Gemini: vectors count a marker word, and the chat model repeats what it was told
const vector = (text: string) => ({ values: [text.split("zeppelin").length - 1, 0.001] })
let batches: number
let failBatches = 0

let RAGService: typeof import("../app/lib/ragService").RAGService

before(async () => {
  process.env.GEMINI_API_KEY_1 = "test-placeholder"
  mock.method(globalThis, "setInterval", () => 0)
  mock.method(GoogleGenerativeAI.prototype, "getGenerativeModel", (params: { systemInstruction?: string }) => ({
    embedContent: async (text: string) => ({ embedding: vector(text) }),
    batchEmbedContents: async ({ requests }: { requests: { content: { parts: { text: string }[] } }[] }) => {
      batches++
      if (failBatches-- > 0) throw new Error("unavailable")
      return { embeddings: requests.map((r) => vector(r.content.parts[0].text)) }
    },
    generateContent: async (prompt: string) => ({
      response: { text: () => `${params.systemInstruction}\n${prompt}` },
    }),
  }))
  ;({ RAGService } = await import("../app/lib/ragService"))
})

const ask = (knowledge: ReturnType<typeof build>) => new RAGService(knowledge).generateResponse("zeppelin?")

test("editing a project's markdown changes what the chat answers", async () => {
  batches = 0
  assert.doesNotMatch(await ask(build()), /zeppelin zeppelin/)

  const project = readdirSync(join(dir, "projects")).sort()[0]
  edit(`projects/${project}`, /$/, "\nIt also steers a zeppelin zeppelin.\n")
  assert.match(await ask(build()), /It also steers a zeppelin zeppelin/)
})

test("the persona name comes from profile.md", async () => {
  edit("profile.md", /^name: .*$/m, "name: Robin Example")
  edit("profile.md", /^firstName: .*$/m, "firstName: Robin")

  const { systemPrompt } = build()
  assert.match(systemPrompt, /^You are Robin Example,/)
  assert.match(systemPrompt, /Act as me, Robin Example/)
  assert.doesNotMatch(systemPrompt, /\{\{/)
  // The chat model is given it as its system instruction
  assert.match(await ask(build()), /^You are Robin Example,/)
})

test("saved vectors are reused only while the text is unchanged", () => {
  const [first, second] = build().chunks
  const hash = createHash("sha256").update(first.content, "utf8").digest("hex")
  const chunks = build(new Map([[hash, [1, 2]]])).chunks

  assert.deepEqual(chunks[0].embedding, [1, 2])
  assert.equal(chunks[1].embedding, undefined)
  assert.equal(chunks[1].title, second.title)
})

test("a missing or broken embeddings file is not an error", (t) => {
  t.mock.method(console, "warn", () => {})
  assert.equal(readEmbeddings(join(dir, "nowhere.json")).size, 0)
  writeFileSync(join(dir, "broken.json"), "{not json")
  assert.equal(readEmbeddings(join(dir, "broken.json")).size, 0)
})

test("missing vectors are computed once, and retried after a failure", async (t) => {
  t.mock.method(console, "error", () => {})
  batches = 0
  failBatches = 1
  const service = new RAGService(build())

  await service.generateResponse("zeppelin?")
  await Promise.all([service.generateResponse("zeppelin?"), service.generateResponse("zeppelin?")])
  await service.generateResponse("zeppelin?")

  // One failed call, then one that worked
  assert.equal(batches, 2)
})
