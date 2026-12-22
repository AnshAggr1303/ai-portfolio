// Run by the `template` CI job after make-template.mjs: fails when something a clone should not
// get is still there.
import { existsSync, readdirSync } from "node:fs"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { OWNER_PATHS, TOOLING_PATHS } from "./owner-files.mjs"

// This script's own repo, wherever it is run from
const root = join(fileURLToPath(import.meta.url), "..", "..")

const listed = [...OWNER_PATHS, ...TOOLING_PATHS].filter((path) => existsSync(join(root, path)))

// Catches a picture added to public/ for the demo but not yet added to OWNER_PATHS
const unlisted = readdirSync(join(root, "public"))
  .filter((name) => name !== "me" && !name.startsWith("placeholder"))
  .map((name) => `public/${name}`)
  .filter((path) => !listed.includes(path))

const found = [...listed, ...unlisted]
if (found.length) {
  console.error(`A clone should not get these:\n${found.map((path) => `  ${path}`).join("\n")}`)
  process.exitCode = 1
} else {
  console.log("No owner files or build tooling left.")
}
