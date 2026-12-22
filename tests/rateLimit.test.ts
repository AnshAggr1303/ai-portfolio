import assert from "node:assert/strict"
import { test } from "node:test"
import { clientIp, createMemoryRateLimitStore } from "../app/lib/rateLimit"

test("drops the least recently active key once the store is full", async () => {
  const store = createMemoryRateLimitStore(1, 60_000, 2)
  await store.hit("a")
  await store.hit("b")
  assert.equal((await store.hit("a")).allowed, false)

  await store.hit("c")
  assert.equal((await store.hit("b")).allowed, false)
  assert.equal((await store.hit("a")).allowed, true)
})

test("prefers the Netlify address, then the last forwarded one", () => {
  const forwarded = "198.51.100.1, 203.0.113.9"
  assert.equal(
    clientIp(new Headers({ "x-nf-client-connection-ip": "203.0.113.5", "x-forwarded-for": forwarded })),
    "203.0.113.5",
  )
  assert.equal(clientIp(new Headers({ "x-forwarded-for": forwarded })), "203.0.113.9")
  assert.equal(clientIp(new Headers()), "unknown")
})
