// Logic edges for #67 (classic landing and chat): the repo itself. Browser behaviour is in
// e2e/eval-67-edge.spec.ts. Expected values come from evals/67/spec.md.
import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
import { existsSync, readFileSync, statSync } from "node:fs"
import { join } from "node:path"
import test from "node:test"
import config from "../portfolio.config"

const root = join(__dirname, "..")
// Split so that this file is not itself a reference to the asset it bans
const OLD_ASSET = ["ansh", "logo.webp"].join("-")
const OLD_REFERENCES = new RegExp([["ansh", "logo"].join("-"), "vecteezy", "hebbkx1anhila5yf"].join("|"), "i")

// Tracked and new files, without the ignored ones. Specs and tests may name the old asset.
const repoFiles = () =>
  execFileSync("git", ["ls-files", "--cached", "--others", "--exclude-standard", "-z"], { cwd: root, encoding: "utf8" })
    .split("\0")
    .filter((file) => file && !/^(evals|tests|e2e|backlog|\.claude)\//.test(file) && !/(^|\/)\.env/.test(file))
    .filter((file) => existsSync(join(root, file)) && statSync(join(root, file)).isFile())

test("C2: the Avengers asset is deleted from public/", () => {
  assert.equal(existsSync(join(root, "public", OLD_ASSET)), false)
})

test("C2: no file names the old asset or the old remote Avengers image", () => {
  const files = repoFiles()
  assert.ok(files.includes("portfolio.config.ts"), "the file list is empty or wrong")
  const offenders = files.filter((file) => OLD_REFERENCES.test(readFileSync(join(root, file), "utf8")))
  assert.deepEqual(offenders, [])
})

test("C2: the configured light logo is a local, non-empty file, so the tile cannot be broken", () => {
  assert.match(config.logo.light, /^\/(?!\/)/)
  const file = join(root, "public", config.logo.light)
  assert.ok(existsSync(file), `${config.logo.light} is missing`)
  assert.ok(statSync(file).size > 0)
})
