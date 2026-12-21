import assert from "node:assert/strict"
import { afterEach, beforeEach, mock, test } from "node:test"
import type { GoogleGenerativeAI } from "@google/generative-ai"
import {
  AllKeysExhaustedError,
  APIKeyManager,
  GeminiRequestError,
} from "../app/lib/apiKeyManager"

// Obviously fake values: no test here reaches the network
const FAKE_KEYS = ["fake-key-one", "fake-key-two", "fake-key-three", "fake-key-four"]

let logs: string[] = []

beforeEach(() => {
  for (let n = 1; n <= 6; n++) delete process.env[`GEMINI_API_KEY_${n}`]
  FAKE_KEYS.forEach((key, i) => {
    process.env[`GEMINI_API_KEY_${i + 1}`] = key
  })
  logs = []
  for (const method of ["log", "warn", "error"] as const) {
    mock.method(console, method, (...args: unknown[]) => {
      logs.push(args.map(String).join(" "))
    })
  }
  mock.timers.enable({ apis: ["Date"], now: Date.UTC(2026, 0, 1, 12) })
})

afterEach(() => {
  mock.restoreAll()
  mock.timers.reset()
})

// Like the SDK's errors, the message may quote the key that was used
function apiError(status: number, key: string, quotaId?: string) {
  return Object.assign(new Error(`request with ${key} failed`), {
    status,
    errorDetails: quotaId ? [{ violations: [{ quotaId }] }] : [],
  })
}

// Runs one request, recording which keys it tried; `fail` decides which ones error
function run(manager: APIKeyManager, fail: (key: string) => Error | null = () => null) {
  const used: string[] = []
  const result = manager.executeWithRetry(async (genAI: GoogleGenerativeAI) => {
    used.push(genAI.apiKey)
    const error = fail(genAI.apiKey)
    if (error) throw error
    return genAI.apiKey
  })
  return { used, result }
}

test("rotates through the keys in turn", async () => {
  const manager = new APIKeyManager()
  const served: string[] = []
  for (let i = 0; i < 5; i++) served.push(await run(manager).result)
  assert.deepEqual(served, [...FAKE_KEYS, FAKE_KEYS[0]])
})

test("cools down a rate-limited key and uses the next one", async () => {
  const manager = new APIKeyManager()
  const first = run(manager, (key) => (key === FAKE_KEYS[0] ? apiError(429, key) : null))
  assert.equal(await first.result, FAKE_KEYS[1])

  for (let i = 0; i < 6; i++) {
    assert.notEqual(await run(manager).result, FAKE_KEYS[0])
  }

  mock.timers.tick(60_001)
  const served: string[] = []
  for (let i = 0; i < 4; i++) served.push(await run(manager).result)
  assert.ok(served.includes(FAKE_KEYS[0]))
})

test("tries every key before giving up, even beyond the retry limit", async () => {
  const manager = new APIKeyManager()
  const { used, result } = run(manager, (key) =>
    key === FAKE_KEYS[3] ? null : apiError(429, key),
  )
  assert.equal(await result, FAKE_KEYS[3])
  assert.equal(used.length, 4)
})

test("throws a generic error at once when all keys are exhausted", async () => {
  const manager = new APIKeyManager()
  const { used, result } = run(manager, (key) => apiError(429, key))
  await assert.rejects(result, AllKeysExhaustedError)
  assert.deepEqual(used, FAKE_KEYS)

  const next = run(manager)
  await assert.rejects(next.result, AllKeysExhaustedError)
  assert.deepEqual(next.used, [])
})

test("keeps a key with no daily quota out until midnight UTC", async () => {
  const manager = new APIKeyManager()
  await assert.rejects(
    run(manager, (key) => apiError(429, key, "RequestsPerDay")).result,
    AllKeysExhaustedError,
  )

  mock.timers.tick(60 * 60 * 1000)
  await assert.rejects(run(manager).result, AllKeysExhaustedError)

  mock.timers.tick(11 * 60 * 60 * 1000)
  await run(manager).result
})

test("stops after three failures that are not about quota or auth", async () => {
  const manager = new APIKeyManager()
  const { used, result } = run(manager, (key) => apiError(500, key))
  await assert.rejects(result, GeminiRequestError)
  assert.equal(used.length, 3)
})

test("applies the per-minute limit per window, not per lifetime", async () => {
  const manager = new APIKeyManager()
  for (let i = 0; i < 60; i++) await run(manager).result
  await assert.rejects(run(manager).result, AllKeysExhaustedError)

  mock.timers.tick(60_001)
  await run(manager).result
})

test("never puts a key in logs or errors", async () => {
  const manager = new APIKeyManager()
  // 403 goes last: it disables every key, so later statuses would never be sent
  for (const status of [500, 429, 403]) {
    await assert.rejects(run(manager, (key) => apiError(status, key)).result, (error: Error) => {
      // Cast: the project's TS lib predates Error.cause
      const { cause } = error as Error & { cause?: unknown }
      const text = `${error.message} ${error.stack} ${String(cause)}`
      return FAKE_KEYS.every((key) => !text.includes(key))
    })
    mock.timers.tick(60_001)
  }

  const output = logs.join("\n")
  assert.ok(output.includes("key_1"))
  for (const key of FAKE_KEYS) assert.ok(!output.includes(key))
})
