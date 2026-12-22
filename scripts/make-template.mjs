// Used by the `template` CI job: turns this checkout into what a stranger gets, by deleting
// everything that belongs to the demo's owner and then running the real setup wizard, which also
// removes the agent tooling.
// It destroys content, so see refusal() for when it is allowed to run.
import { execFileSync } from "node:child_process"
import { existsSync, readdirSync, realpathSync, rmSync } from "node:fs"
import { join } from "node:path"
import { PassThrough } from "node:stream"
import { fileURLToPath } from "node:url"
import { TOOLING_PATHS } from "./owner-files.mjs"
import { runSetup } from "./setup.mjs"

// Everything this script or the wizard deletes or rewrites, apart from .env.local
const AT_RISK = ["content", "assets", "public", "portfolio.config.ts", ...TOOLING_PATHS]

/**
 * Why the script must not run, or null when it may.
 * @param {{ root: string, env: Record<string, string | undefined>, argv: string[] }} options
 */
export function refusal({ root, env, argv }) {
  const warning = `This deletes content/, assets/, the agent tooling and the pictures in public/, and rewrites portfolio.config.ts.`

  // Not `CI`: people export that for other tools, and any value of it is truthy
  if (env.GITHUB_ACTIONS !== "true" && !argv.includes("--yes")) {
    return `${warning} Run it on a throwaway copy, with --yes.`
  }

  let changes
  try {
    changes = execFileSync("git", ["status", "--porcelain", "--untracked-files=all", "--", ...AT_RISK], {
      cwd: root,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    })
  } catch {
    return `${warning} It could not ask git whether they hold unsaved work, so it left them alone.`
  }
  return changes ? `${warning} These have changes git has not saved, so commit them first:\n${changes}` : null
}

async function makeTemplate(root) {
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
  // Name, role, email, three links, the key (or "no" to keep an existing key file), then "remove tooling"
  const answers = ["Sam Sample", "Developer", "", "github.com/sam", "", "", hadEnv ? "n" : "placeholder-key", "y"]
  input.end(answers.join("\n") + "\n")
  await runSetup({ root, input })

  // The build has to work the way a fresh deploy does, without a key
  if (!hadEnv) rmSync(envPath, { force: true })
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = join(fileURLToPath(import.meta.url), "..", "..")
  const reason = refusal({ root, env: process.env, argv: process.argv.slice(2) })
  if (reason) {
    console.error(reason)
    process.exitCode = 1
  } else {
    // No top-level await: the tests load this file as CommonJS
    makeTemplate(root).catch((error) => {
      console.error(error.message)
      process.exitCode = 1
    })
  }
}
