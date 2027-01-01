import assert from "node:assert/strict"
import { readFileSync, readdirSync } from "node:fs"
import { join } from "node:path"
import { test } from "node:test"
import { content } from "../generated/content"
import config from "../portfolio.config"
import { MessageProcessor } from "../app/lib/messageProcessor"
import { IntentAnalyzer } from "../app/lib/intentAnalyzer"
import { ConversationMemory } from "../app/lib/conversationMemory"
import { ComponentContextManager } from "../app/lib/componentContextManager"

const root = join(__dirname, "..")

test("the owner's name appears in app/ only in comments", () => {
  const name = content.profile.firstName.toLowerCase()
  const offenders: string[] = []
  for (const file of readdirSync(join(root, "app"), { recursive: true, encoding: "utf8" })) {
    if (!/\.(tsx?|css|json)$/.test(file)) continue
    const code = readFileSync(join(root, "app", file), "utf8")
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/^\s*\/\/.*$/gm, "")
      // A cookie attribute, not a name: it contains "Sam", the sample owner of a fresh template
      .replace(/\bSameSite\b/g, "")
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

const afterFunCard = [
  {
    id: "1",
    role: "assistant" as const,
    content: "",
    timestamp: new Date(),
    type: "fun" as const,
    componentContext: { type: "fun" as const, shown: true, userQuery: "q" },
  },
]

// Only the demo's content/ names this trek, so a fork skips it
test(
  "the demo's own elaboration pattern matches",
  { skip: !content.chat.elaboration.fun.includes("kedarnath") },
  () => {
    assert.equal(IntentAnalyzer.analyzeIntent("how was kedarnath", afterFunCard).intentType, "elaboration")
  },
)

test("elaboration patterns from content/ are used", () => {
  // A pattern of the test's own, so this holds for anyone's content/
  const original = content.chat.elaboration.fun
  content.chat.elaboration.fun = "how was.*zeppelin"
  try {
    assert.equal(IntentAnalyzer.analyzeIntent("how was the zeppelin", afterFunCard).intentType, "elaboration")
  } finally {
    content.chat.elaboration.fun = original
  }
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
