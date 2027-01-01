import assert from "node:assert/strict"
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { PassThrough } from "node:stream"
import { test, type TestContext } from "node:test"
import { buildChatKnowledge } from "../scripts/build-chat-knowledge.mjs"
import { loadContent } from "../scripts/load-content.mjs"
import { envFile, runSetup } from "../scripts/setup.mjs"

const root = join(__dirname, "..")
const starter = join(root, "examples", "starter-content")
const DUMMY_KEY = "dummy-key-for-tests"

// A throwaway clone: the parts of the repo the wizard touches, plus an owner's content to protect
function clone(t: TestContext) {
  const dir = mkdtempSync(join(tmpdir(), "setup-"))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  cpSync(starter, join(dir, "examples", "starter-content"), { recursive: true })
  cpSync(join(root, "portfolio.config.ts"), join(dir, "portfolio.config.ts"))
  mkdirSync(join(dir, "content"))
  writeFileSync(join(dir, "content", "owner.md"), "keep me")
  return dir
}

async function run(dir: string, answers: string[]) {
  const input = new PassThrough()
  const output = new PassThrough()
  let shown = ""
  output.on("data", (chunk) => (shown += chunk))
  input.end(answers.map((answer) => `${answer}\n`).join(""))
  await runSetup({ root: dir, input, output })
  return shown
}

// The key file is checked by size only, so no test ever reads one
const envSize = (dir: string) => statSync(join(dir, ".env.local")).size

test("the sample content is complete: valid, three projects, every picture present", () => {
  const { content } = loadContent(join(starter, "content"))
  assert.equal(content.projects.length, 3)

  const paths = JSON.stringify(content).match(/\/me\/[\w.-]+/g) ?? []
  assert.ok(paths.length > 0)
  for (const path of paths) assert.ok(existsSync(join(starter, "public-me", path.slice(4))), path)
})

test("the sample chat speaks as the sample persona and knows nothing of the owner", () => {
  const chat = buildChatKnowledge(loadContent(join(starter, "content")))

  assert.match(chat.systemPrompt, /^You are Jordan Lee,[\s\S]*Act as me, Jordan Lee/)
  assert.ok(chat.chunks.some((chunk: { title: string }) => chunk.title === "More About Me"))
  assert.doesNotMatch(JSON.stringify(chat), /\{\{|ansh|gurgaon|manipal|study buddy/i)
})

test("setup writes the answers into a fresh copy of the sample", async (t) => {
  const dir = clone(t)
  // The owner's saved vectors must go with the rest of their content
  writeFileSync(join(dir, "content", "knowledge.embeddings.json"), "[]")
  const shown = await run(dir, [
    "y",
    'Ada "The: First" $& Byron',
    "Engineer",
    "not-an-email",
    "ada@example.org",
    "github.com/ada",
    "",
    "nonsense",
    "https://ada.dev",
    "",
    "has a space",
    DUMMY_KEY,
  ])

  const { content } = loadContent(join(dir, "content"))
  assert.equal(content.profile.name, 'Ada "The: First" $& Byron')
  assert.equal(content.profile.firstName, "Ada")
  assert.equal(content.profile.role, "Engineer")
  assert.equal(content.profile.email, "ada@example.org")
  assert.equal(content.profile.handle, "@ada")
  assert.deepEqual(content.profile.links, { GitHub: "https://github.com/ada", Website: "https://ada.dev/" })
  assert.ok(content.profile.bio.length > 0)

  assert.ok(!existsSync(join(dir, "content", "owner.md")))
  assert.ok(!existsSync(join(dir, "content", "knowledge.embeddings.json")))
  assert.match(buildChatKnowledge(loadContent(join(dir, "content"))).systemPrompt, /Act as me, Ada /)
  assert.deepEqual(readdirSync(join(dir, "public", "me")), readdirSync(join(starter, "public-me")))

  const config = readFileSync(join(dir, "portfolio.config.ts"), "utf8")
  // A fixed title here would override the name in profile.md
  assert.doesNotMatch(config, /^\s*siteTitle:\s*"/m)
  assert.match(config, /light:\s*"\/me\/logo\.svg"/)
  assert.match(config, /dark: "\/me\/logo\.svg"/)
  // Not to be confused with logo.dark, which setup rewrites
  assert.match(config, /defaultTheme: "dark"/)

  assert.equal(envSize(dir), envFile(DUMMY_KEY).length)
  assert.equal(envFile(DUMMY_KEY), `GEMINI_API_KEY_1=${DUMMY_KEY}\n`)
  assert.ok(!shown.includes(DUMMY_KEY), "the key must not be printed")
})

test("in a terminal the key is not echoed while it is typed", async (t) => {
  const dir = clone(t)
  const input = Object.assign(new PassThrough(), { isTTY: true, setRawMode: () => {} })
  const output = Object.assign(new PassThrough(), { isTTY: true })
  // Decline the content question, then type the key once it is asked for
  const answers = ["n", DUMMY_KEY]
  let shown = ""
  output.on("data", (chunk) => {
    shown += chunk
    if (/(\[y\/N\]|hidden\):) $/.test(String(chunk))) setImmediate(() => input.write(`${answers.shift()}\r`))
  })

  await runSetup({ root: dir, input, output })

  assert.equal(envSize(dir), envFile(DUMMY_KEY).length)
  assert.ok(shown.includes("n"), "ordinary answers are echoed")
  assert.ok(!shown.includes(DUMMY_KEY))
})

test("saying no to both questions changes nothing", async (t) => {
  const dir = clone(t)
  writeFileSync(join(dir, ".env.local"), "untouched")
  const config = readFileSync(join(dir, "portfolio.config.ts"), "utf8")

  await run(dir, ["", "n"])

  assert.deepEqual(readdirSync(join(dir, "content")), ["owner.md"])
  assert.equal(envSize(dir), "untouched".length)
  assert.equal(readFileSync(join(dir, "portfolio.config.ts"), "utf8"), config)
})

test("the demo pictures go on the first run only, so later ones of the same name are safe", async (t) => {
  const dir = clone(t)
  mkdirSync(join(dir, "public"))
  const photo = join(dir, "public", "profile.webp")
  const answers = ["y", "Ada", "Engineer", "", "", "", ""]

  writeFileSync(photo, "the demo owner's")
  await run(dir, [...answers, DUMMY_KEY])
  assert.ok(!existsSync(photo))

  writeFileSync(photo, "mine")
  await run(dir, [...answers, "n"])
  assert.equal(readFileSync(photo, "utf8"), "mine")
})

test("tooling stays unless the answer is a yes, and is not offered once it is gone", async (t) => {
  const dir = clone(t)
  writeFileSync(join(dir, ".env.local"), "untouched")
  writeFileSync(join(dir, "CLAUDE.md"), "rules")
  mkdirSync(join(dir, "backlog"))

  assert.match(await run(dir, ["n", "n", "nah"]), /tooling/)
  assert.ok(existsSync(join(dir, "backlog")))

  await run(dir, ["n", "n", ""])
  assert.ok(!existsSync(join(dir, "backlog")) && !existsSync(join(dir, "CLAUDE.md")))

  // Written by the user afterwards
  writeFileSync(join(dir, "CLAUDE.md"), "mine")
  assert.doesNotMatch(await run(dir, ["n", "n"]), /tooling/)
  assert.ok(existsSync(join(dir, "CLAUDE.md")))
})

test("quitting half way changes nothing", async (t) => {
  const dir = clone(t)
  await assert.rejects(run(dir, ["y", "Ada"]), /cancelled/)

  assert.deepEqual(readdirSync(join(dir, "content")), ["owner.md"])
  assert.ok(!existsSync(join(dir, ".env.local")))
})
