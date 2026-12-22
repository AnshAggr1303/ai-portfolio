// Used by the `template` CI job: turns this checkout into what a stranger gets, by deleting
// everything that belongs to the demo's owner and then running the real setup wizard.
// It destroys content, so it only runs on CI or with --yes.
import { existsSync, readdirSync, rmSync } from "node:fs"
import { join } from "node:path"
import { PassThrough } from "node:stream"
import { fileURLToPath } from "node:url"
import { runSetup } from "./setup.mjs"

if (!process.env.CI && !process.argv.includes("--yes")) {
  console.error("This deletes content/, assets/ and the pictures in public/. Run it on a throwaway copy, with --yes.")
  process.exit(1)
}

const root = join(fileURLToPath(import.meta.url), "..", "..")

// Only the placeholders in public/ may be reused (see LICENSE), so new owner files are covered too
const owned = [
  "content",
  "assets",
  ...readdirSync(join(root, "public"))
    .filter((name) => !name.startsWith("placeholder"))
    .map((name) => join("public", name)),
]
for (const path of owned) rmSync(join(root, path), { recursive: true, force: true })

const envPath = join(root, ".env.local")
const hadEnv = existsSync(envPath)

const input = new PassThrough()
// Name, role, email, three links, then the key (or "no" to keep an existing key file)
input.end(["Sam Sample", "Developer", "", "github.com/sam", "", "", hadEnv ? "n" : "placeholder-key"].join("\n") + "\n")
await runSetup({ root, input })

// The build has to work the way a fresh deploy does, without a key
if (!hadEnv) rmSync(envPath, { force: true })
