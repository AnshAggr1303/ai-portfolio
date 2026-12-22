import assert from "node:assert/strict"
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { after, test } from "node:test"

// The repo's own content is the valid sample; the broken one is a copy with two mistakes
const validDir = join(process.cwd(), "content")
const brokenDir = mkdtempSync(join(tmpdir(), "content-"))
after(() => rmSync(brokenDir, { recursive: true, force: true }))

test("valid content loads", async () => {
  const { loadContent } = await import("../scripts/load-content.mjs")
  const { content, knowledge } = loadContent(validDir)

  assert.ok(content.profile.name)
  assert.ok(content.projects.length > 0)
  assert.ok(knowledge.length > 0)
})

test("broken content names the file and each bad field", async () => {
  const { loadContent } = await import("../scripts/load-content.mjs")
  cpSync(validDir, brokenDir, { recursive: true })
  const profile = join(brokenDir, "profile.md")
  writeFileSync(
    profile,
    readFileSync(profile, "utf8")
      .replace(/^email:.*\r?\n/m, "")
      .replace(/^role:.*$/m, "role: 42"),
  )

  assert.throws(
    () => loadContent(brokenDir),
    (error: Error) => {
      assert.match(error.message, /content\/profile\.md: email: Required/)
      assert.match(error.message, /content\/profile\.md: role: Expected string/)
      return true
    },
  )
})
