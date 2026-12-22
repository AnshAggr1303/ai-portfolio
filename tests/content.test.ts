import assert from "node:assert/strict"
import { createHash } from "node:crypto"
import { readFileSync, readdirSync } from "node:fs"
import { join } from "node:path"
import { test } from "node:test"
import { knowledge } from "../generated/knowledge"
import { content } from "../generated/content"
import config from "../portfolio.config"
import { MessageProcessor } from "../app/lib/messageProcessor"
import { IntentAnalyzer } from "../app/lib/intentAnalyzer"
import { ConversationMemory } from "../app/lib/conversationMemory"
import { ComponentContextManager } from "../app/lib/componentContextManager"
import embeddings from "../content/knowledge.embeddings.json"

const root = join(__dirname, "..")

test("knowledge text is byte-identical to what was embedded", () => {
  const embedded = knowledge.filter((entry) => entry.embed)
  assert.equal(embedded.length, embeddings.length)
  for (const entry of embedded) {
    const match = embeddings.find((e) => e.title === entry.title)
    assert.ok(match, `no embedding for "${entry.title}"`)
    assert.equal(match.type, entry.type)
    assert.equal(createHash("sha256").update(entry.content, "utf8").digest("hex"), match.contentHash, entry.title)
  }
})

test("the owner's name appears in app/ only in comments", () => {
  const name = content.profile.firstName.toLowerCase()
  const offenders: string[] = []
  for (const file of readdirSync(join(root, "app"), { recursive: true, encoding: "utf8" })) {
    if (!/\.(tsx?|css|json)$/.test(file)) continue
    const code = readFileSync(join(root, "app", file), "utf8")
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/^\s*\/\/.*$/gm, "")
    if (code.toLowerCase().includes(name)) offenders.push(file)
  }
  assert.deepEqual(offenders, [])
})

test("prompt and fallback text comes from content/", () => {
  const shown = { type: "projects" as const, shown: true, userQuery: "q" }
  const prompt = ComponentContextManager.buildComponentContext(shown)
  for (const project of content.projects) assert.ok(prompt.includes(`- ${project.title}`))
  assert.ok(prompt.includes(content.chat.context.projects))
  assert.equal(ComponentContextManager.getComponentFallbackResponse(shown), content.chat.fallbacks.projects)
})

test("elaboration patterns from content/ still match", () => {
  const recent = [
    {
      id: "1",
      role: "assistant" as const,
      content: "",
      timestamp: new Date(),
      type: "fun" as const,
      componentContext: { type: "fun" as const, shown: true, userQuery: "q" },
    },
  ]
  assert.equal(IntentAnalyzer.analyzeIntent("how was kedarnath", recent).intentType, "elaboration")
})

test("remembered highlights and query notes are labelled from content/", () => {
  const { memory } = content.chat
  const cases = [
    { type: "fun" as const, highlight: memory.fun.highlight },
    { type: "projects" as const, highlight: memory.projects.highlight },
  ]
  for (const { type, highlight } of cases) {
    ConversationMemory.updateComponentMemory({
      id: type,
      role: "assistant",
      content: "",
      timestamp: new Date(),
      type,
      componentContext: { type, shown: true, userQuery: "q" },
    })
    const prompt = ConversationMemory.buildContextString(type)
    if (highlight) assert.ok(prompt.includes(`- ${highlight.label}: ${highlight.description}\n`))
  }
  assert.ok(ConversationMemory.getEnhancedContext("professional experience").includes(memory.experienceQueryNote))
  ConversationMemory.clearMemory()
})

test("a section switched off in the config is answered without its card", () => {
  assert.equal(MessageProcessor.processMessage("show me your skills", []).componentType, "skills")
  config.sections.skills = false
  try {
    const result = MessageProcessor.processMessage("show me your skills", [])
    assert.equal(result.shouldShowComponent, false)
    assert.equal(result.intentAnalysis.intentType, "informational")
  } finally {
    config.sections.skills = true
  }
})
