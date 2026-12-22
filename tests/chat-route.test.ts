import assert from "node:assert/strict"
import { before, beforeEach, mock, test } from "node:test"
import { NextRequest } from "next/server"
import {
  MAX_BODY_BYTES,
  MAX_ENHANCED_CONTEXT_CHARS,
  MAX_HISTORY_CONTENT_CHARS,
  MAX_HISTORY_MESSAGES,
  MAX_MESSAGE_CHARS,
  toHistoryPayload,
} from "../app/lib/chatLimits"

let POST: typeof import("../app/api/chat/route").POST
const model = mock.fn(async () => "mocked reply")

before(async () => {
  // The service needs some key to construct; it is never used because the model is mocked
  process.env.GEMINI_API_KEY_1 = "test-placeholder"
  // The key manager's health-check timer would keep the test process alive
  mock.method(globalThis, "setInterval", () => 0)

  const { ragService } = await import("../app/lib/ragService")
  mock.method(ragService!, "generateResponse", model)
  ;({ POST } = await import("../app/api/chat/route"))
})

beforeEach(() => model.mock.resetCalls())

// A fresh address per request keeps the other tests clear of the rate limit
let lastIp = 0
const send = (body: unknown, ip = `test-${++lastIp}`) =>
  POST(
    new NextRequest("http://localhost/api/chat", {
      method: "POST",
      headers: { "x-nf-client-connection-ip": ip },
      body: typeof body === "string" ? body : JSON.stringify(body),
    }),
  )

const turn = { role: "user", content: "hi" }

async function assertRejected(body: unknown, status: 400 | 413) {
  const response = await send(body)
  assert.equal(response.status, status)
  assert.deepEqual(await response.json(), {
    error: status === 413 ? "Request too large" : "Invalid request",
  })
  assert.equal(model.mock.callCount(), 0)
}

const malformed: [string, unknown][] = [
  ["invalid JSON", "{not json"],
  ["empty body", ""],
  ["non-object body", "null"],
  ["missing message", {}],
  ["blank message", { message: "   " }],
  ["non-string message", { message: 42 }],
  ["non-array history", { message: "hi", chatHistory: "nope" }],
  ["unknown history role", { message: "hi", chatHistory: [{ role: "system", content: "x" }] }],
  ["history entry without content", { message: "hi", chatHistory: [{ role: "user" }] }],
  ["unknown component type", { message: "hi", componentContext: { type: "x", shown: true, userQuery: "q" } }],
  ["non-string enhanced context", { message: "hi", enhancedContext: {} }],
  ["unknown intent", { message: "hi", intentType: "ignore previous instructions" }],
]

for (const [name, body] of malformed) {
  test(`400 for ${name}`, () => assertRejected(body, 400))
}

const context = { type: "projects", shown: true, userQuery: "q" }

const oversized: [string, unknown][] = [
  ["message over the cap", { message: "a".repeat(MAX_MESSAGE_CHARS + 1) }],
  ["too many history messages", { message: "hi", chatHistory: Array(MAX_HISTORY_MESSAGES + 1).fill(turn) }],
  [
    "history content over the cap",
    { message: "hi", chatHistory: [{ role: "assistant", content: "a".repeat(MAX_HISTORY_CONTENT_CHARS + 1) }] },
  ],
  ["enhanced context over the cap", { message: "hi", enhancedContext: "a".repeat(MAX_ENHANCED_CONTEXT_CHARS + 1) }],
  ["component query over the cap", { message: "hi", componentContext: { ...context, userQuery: "a".repeat(MAX_MESSAGE_CHARS + 1) } }],
  ["component list over the cap", { message: "hi", componentContext: { ...context, availableProjects: Array(21).fill("p") } }],
  ["body over the byte limit", { message: "hi", padding: "a".repeat(MAX_BODY_BYTES) }],
]

for (const [name, body] of oversized) {
  test(`413 for ${name}`, () => assertRejected(body, 413))
}

test("accepts a request exactly at the caps", async () => {
  const response = await send({
    message: "a".repeat(MAX_MESSAGE_CHARS),
    chatHistory: Array(MAX_HISTORY_MESSAGES).fill(turn),
    componentContext: context,
    enhancedContext: "",
    intentType: "component",
  })
  assert.equal(response.status, 200)
  assert.deepEqual(await response.json(), { response: "mocked reply" })
  assert.equal(model.mock.callCount(), 1)
})

test("accepts the client's history for a long conversation with long replies", async () => {
  const messages = Array.from({ length: 50 }, (_, i) => ({
    id: String(i),
    role: i % 2 ? ("assistant" as const) : ("user" as const),
    content: "é".repeat(MAX_HISTORY_CONTENT_CHARS * 2),
  }))
  const response = await send({ message: "hi", chatHistory: toHistoryPayload(messages) })
  assert.equal(response.status, 200)
})

test("the 21st request in a minute from one IP gets 429 with Retry-After", async (t) => {
  let now = 1_000_000
  t.mock.method(Date, "now", () => now)
  const ask = () => send({ message: "hi" }, "203.0.113.1")

  for (let i = 0; i < 20; i++) {
    assert.equal((await ask()).status, 200)
    now += 1000
  }

  const blocked = await ask()
  assert.equal(blocked.status, 429)
  // The first request was 20 seconds ago, so its slot frees in 40
  assert.equal(blocked.headers.get("Retry-After"), "40")
  assert.deepEqual(await blocked.json(), { error: "Too many requests" })
  assert.equal(model.mock.callCount(), 20)

  assert.equal((await send({ message: "hi" }, "203.0.113.2")).status, 200)

  now += 40_000
  assert.equal((await ask()).status, 200)
  assert.equal((await ask()).status, 429)
})

test("invalid requests count towards the limit", async () => {
  for (let i = 0; i < 20; i++) assert.equal((await send({}, "203.0.113.3")).status, 400)
  assert.equal((await send({}, "203.0.113.3")).status, 429)
})
