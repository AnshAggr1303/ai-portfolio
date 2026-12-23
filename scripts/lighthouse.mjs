// `npm run lighthouse`: builds the site, serves it, audits / and /chat as a phone and fails when a
// score is under budget. `--check <dir>` only grades reports that are already there.
import { spawn } from "node:child_process"
import { existsSync, mkdirSync, readFileSync, realpathSync, rmSync } from "node:fs"
import { createServer } from "node:net"
import { join, resolve } from "node:path"
import { fileURLToPath } from "node:url"

export const BUDGETS = {
  "/": { performance: 90, accessibility: 95, "best-practices": 95, seo: 95 },
  "/chat": { accessibility: 95, "best-practices": 95 },
}

const REPORT_NAMES = { "/": "home", "/chat": "chat" }
const root = fileURLToPath(new URL("..", import.meta.url))

// One line for each budgeted category that is under, or has no score at all
export function failures(path, report) {
  return Object.entries(BUDGETS[path]).flatMap(([id, minimum]) => {
    const score = report?.categories?.[id]?.score
    if (typeof score !== "number") return [`${path}: ${id} has no score (needs ${minimum})`]
    const points = Math.round(score * 100)
    return points < minimum ? [`${path}: ${id} is ${points}, needs ${minimum}`] : []
  })
}

function grade(dir) {
  const found = Object.entries(REPORT_NAMES).flatMap(([path, name]) => {
    const file = join(dir, `${name}.report.json`)
    let report
    try {
      report = JSON.parse(readFileSync(file, "utf8"))
    } catch (error) {
      return [`${path}: cannot read ${file} (${error.message})`]
    }
    const scores = Object.entries(report?.categories ?? {}).map(
      ([id, { score }]) => `${id} ${typeof score === "number" ? Math.round(score * 100) : "-"}`,
    )
    console.log(`${path}  ${scores.join(", ")}`)
    return failures(path, report)
  })

  for (const line of found) console.error(line)
  if (found.length === 0) console.log("Lighthouse budget met.")
  return found.length === 0
}

// Runs a command to the end, showing its output
function run(command, args, options) {
  return new Promise((done, fail) => {
    const child = spawn(command, args, { cwd: root, stdio: "inherit", ...options })
    child.on("error", fail)
    child.on("exit", (code) => (code === 0 ? done() : fail(new Error(`${command} ${args[0]} exited with ${code}`))))
  })
}

function freePort() {
  return new Promise((done, fail) => {
    const probe = createServer().on("error", fail)
    probe.listen(0, () => {
      const { port } = probe.address()
      probe.close(() => done(port))
    })
  })
}

async function waitFor(url, server) {
  for (let attempt = 0; attempt < 120; attempt++) {
    if (server.exitCode !== null) throw new Error("the server stopped before it was ready")
    if (await fetch(url).then((response) => response.ok, () => false)) return
    await new Promise((done) => setTimeout(done, 500))
  }
  throw new Error(`no answer from ${url}`)
}

// Playwright's Chromium, which the e2e tests already need, so nothing else is downloaded. Without it
// Lighthouse looks for an installed Chrome. CHROME_PATH overrides both.
async function chromePath() {
  if (process.env.CHROME_PATH) return process.env.CHROME_PATH
  const { chromium } = await import("@playwright/test")
  return existsSync(chromium.executablePath()) ? chromium.executablePath() : undefined
}

async function audit(dir) {
  // A report left from an earlier run must not be graded as this one's
  rmSync(dir, { recursive: true, force: true })
  await run("npm", ["run", "build"])
  mkdirSync(dir, { recursive: true })

  const port = await freePort()
  const next = join(root, "node_modules", "next", "dist", "bin", "next")
  const server = spawn(process.execPath, [next, "start", "-p", String(port)], { cwd: root, stdio: "ignore" })
  const stop = () => server.kill("SIGTERM")
  process.once("exit", stop)
  for (const signal of ["SIGINT", "SIGTERM"]) process.once(signal, () => process.exit(1))

  try {
    const origin = `http://localhost:${port}`
    await waitFor(origin, server)
    const chrome = await chromePath()
    const cli = join(root, "node_modules", "lighthouse", "cli", "index.js")

    for (const [path, name] of Object.entries(REPORT_NAMES)) {
      // Mobile, with simulated throttling, is Lighthouse's default
      await run(
        process.execPath,
        [
          cli,
          `${origin}${path}`,
          "--output=json",
          "--output=html",
          // With two outputs Lighthouse adds .report.json and .report.html to this
          `--output-path=${join(dir, name)}`,
          "--chrome-flags=--headless=new",
          "--quiet",
        ],
        { env: { ...process.env, ...(chrome && { CHROME_PATH: chrome }) } },
      )
    }
  } finally {
    stop()
  }
}

async function main(args) {
  if (args[0] === "--check") {
    if (!args[1]) throw new Error("usage: node scripts/lighthouse.mjs --check <dir>")
    return grade(resolve(args[1]))
  }
  const dir = join(root, "lighthouse")
  await audit(dir)
  return grade(dir)
}

// Importing this file, as the tests do, must not run anything
if (process.argv[1] && existsSync(process.argv[1]) && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).then(
    (passed) => (process.exitCode = passed ? 0 : 1),
    (error) => {
      console.error(error.message)
      process.exitCode = 1
    },
  )
}
