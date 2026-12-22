import assert from "node:assert/strict"
import { before, test } from "node:test"
import { NextRequest } from "next/server"
import { content } from "../generated/content"

let POST: typeof import("../app/api/chat/route").POST
let DEMO_MESSAGE: string

before(async () => {
  for (let n = 1; n <= 6; n++) delete process.env[`GEMINI_API_KEY_${n}`]
  // Importing with no key must not throw: `next build` imports the route the same way
  ;({ POST } = await import("../app/api/chat/route"))
  ;({ DEMO_MESSAGE } = await import("../app/lib/demoMode"))
})

const send = (body: unknown) =>
  POST(new NextRequest("http://localhost/api/chat", { method: "POST", body: JSON.stringify(body) }))

test("without a key, questions get the demo message", async () => {
  for (const intentType of ["informational", "philosophical", "elaboration", undefined]) {
    const response = await send({ message: "What drives you?", intentType })
    assert.equal(response.status, 200)
    assert.deepEqual(await response.json(), { response: DEMO_MESSAGE })
  }
})

test("without a key, a card follow-up is the line written in content/", async () => {
  const componentContext = { type: "projects", shown: true, userQuery: "projects" }
  const response = await send({ message: "projects", componentContext, intentType: "component" })
  assert.equal(response.status, 200)
  assert.deepEqual(await response.json(), { response: content.chat.fallbacks.projects })
})

test("without a key, bad input is still rejected", async () => {
  assert.equal((await send({})).status, 400)
})
