import assert from "node:assert/strict"
import { execFileSync, spawnSync } from "node:child_process"
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, symlinkSync } from "node:fs"
import { tmpdir } from "node:os"
import { basename, join } from "node:path"
import { test, type TestContext } from "node:test"
import { parse } from "yaml"

const ROOT = join(__dirname, "..")
const read = (path: string) => readFileSync(join(ROOT, path), "utf8")

type Config = {
  typescript: { ignoreBuildErrors?: unknown } | null
  eslint: { ignoreDuringBuilds?: unknown } | null
  images: { formats?: string[]; remotePatterns?: { hostname?: string }[] }
  headers: { source: string; headers: { key: string; value: string }[] }[]
}

// A fresh process for each environment, since the config may read it while loading
function loadConfig(env: Record<string, string>): Config {
  const script = `
    const c = require("./next.config.js")
    Promise.resolve(c.headers()).then((headers) => process.stdout.write(JSON.stringify(
      { typescript: c.typescript ?? null, eslint: c.eslint ?? null, images: c.images, headers })))`
  const out = execFileSync(process.execPath, ["-e", script], {
    cwd: ROOT,
    encoding: "utf8",
    env: { PATH: process.env.PATH ?? "", ...env } as unknown as NodeJS.ProcessEnv,
  })
  return JSON.parse(out)
}

const ENVIRONMENTS: Record<string, Record<string, string>> = {
  "a bare shell": {},
  "a local production build": { NODE_ENV: "production" },
  development: { NODE_ENV: "development" },
  "GitHub Actions": { NODE_ENV: "production", CI: "true", GITHUB_ACTIONS: "true" },
  Netlify: { NODE_ENV: "production", CI: "true", NETLIFY: "true", CONTEXT: "production" },
  "a Netlify preview": { NODE_ENV: "production", NETLIFY: "true", CONTEXT: "deploy-preview" },
}

test("C1: no environment switches the build's type or lint errors back off", () => {
  for (const [name, env] of Object.entries(ENVIRONMENTS)) {
    const config = loadConfig(env)
    assert.notEqual(config.typescript?.ignoreBuildErrors, true, `typescript.ignoreBuildErrors on ${name}`)
    assert.notEqual(config.eslint?.ignoreDuringBuilds, true, `eslint.ignoreDuringBuilds on ${name}`)
  }
})

test("C1: no other Next config file in the root ignores errors", () => {
  for (const ext of ["mjs", "cjs", "ts", "mts", "cts", "json"]) {
    const file = `next.config.${ext}`
    if (!existsSync(join(ROOT, file))) continue
    assert.doesNotMatch(read(file), /ignore(BuildErrors|DuringBuilds)["']?\s*:\s*(?!false\b)/, file)
  }
})

// What a stranger or CI would have on disk. Env files are never copied, and nor is the temporary
// type error another eval may be holding in app/ at this moment.
function copyOfRepo(t: TestContext) {
  const dir = mkdtempSync(join(tmpdir(), "eval54-"))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const skip = ["node_modules", ".git", ".next", "generated", "test-results", "playwright-report"]
  cpSync(ROOT, dir, {
    recursive: true,
    filter: (src) => {
      const name = basename(src)
      return src === ROOT || !(skip.includes(name) || name.startsWith(".env") || name.startsWith("eval54-"))
    },
  })
  return dir
}

function run(cwd: string, args: string[]) {
  const env = { ...process.env }
  for (const key of Object.keys(env)) if (key.startsWith("GEMINI_")) delete env[key]
  const result = spawnSync(process.execPath, args, { cwd, env, encoding: "utf8", timeout: 240_000 })
  assert.equal(result.status, 0, `${args.join(" ")}\n${result.stdout}\n${result.stderr}`)
}

const typeCheck = (dir: string) =>
  run(dir, [join("node_modules", "typescript", "bin", "tsc"), "--noEmit", "--incremental", "false"])

test("C3: the current code type-checks", { timeout: 300_000 }, (t) => {
  const dir = copyOfRepo(t)
  symlinkSync(join(ROOT, "node_modules"), join(dir, "node_modules"))
  run(dir, [join("scripts", "generate-content.mjs")])
  typeCheck(dir)
})

test("C3: a starter-content clone type-checks, so its first strict build can pass", { timeout: 300_000 }, (t) => {
  const dir = copyOfRepo(t)
  // make-template only runs where git can confirm nothing unsaved would be lost
  const git = (...args: string[]) =>
    execFileSync(
      "git",
      ["-c", "user.name=t", "-c", "user.email=t@example.org", "-c", "commit.gpgsign=false",
        "-c", "core.hooksPath=/dev/null", ...args],
      { cwd: dir, stdio: "ignore" },
    )
  git("init")
  git("add", "-A")
  git("commit", "-m", "start")
  symlinkSync(join(ROOT, "node_modules"), join(dir, "node_modules"))

  run(dir, [join("scripts", "make-template.mjs"), "--yes"])
  run(dir, [join("scripts", "generate-content.mjs")])
  typeCheck(dir)
})

type Step = { run?: string; if?: unknown; "continue-on-error"?: unknown }
type Job = { steps: Step[]; if?: unknown; "continue-on-error"?: unknown }

test("C3: the template job runs setup, build and type check, none skippable or allowed to fail", () => {
  const job: Job = parse(read(".github/workflows/ci.yml")).jobs.template
  assert.ok(job, "no template job")
  assert.equal(job.if, undefined, "the job has a condition")
  assert.ok(!job["continue-on-error"], "the job is allowed to fail")
  for (const step of job.steps) {
    assert.equal(step.if, undefined, `step has a condition: ${step.run}`)
    assert.ok(!step["continue-on-error"], `step is allowed to fail: ${step.run}`)
  }
  // Exact commands, so that `|| true` or a skipping flag does not pass
  const commands = job.steps.map((step) => step.run?.trim())
  const setup = commands.findIndex((c) => c === "node scripts/make-template.mjs" || c === "npm run setup")
  assert.ok(setup >= 0, "setup step")
  assert.ok(commands.indexOf("npm run build") > setup, "npm run build after setup")
  assert.ok(commands.indexOf("npx tsc --noEmit") > setup, "tsc after setup")
})

// The heading section that talks about a failed build, without anything a reader cannot see
function failedBuildSection() {
  const visible = read("docs/make-your-own.md").replace(/<!--[\s\S]*?(-->|$)/g, "")
  // Split at headings, but not at "# comment" lines inside code fences
  const sections = [""]
  let fenced = false
  for (const line of visible.split("\n")) {
    if (line.startsWith("```")) fenced = !fenced
    if (!fenced && /^#{1,6} /.test(line)) sections.push("")
    sections[sections.length - 1] += `${line}\n`
  }
  const found = sections.filter((s) => /\bfail(s|ed|ure)?\b/i.test(s) && /\bbuild/i.test(s))
  assert.ok(found.length > 0, "no section of docs/make-your-own.md is about a failed build")
  return found.join("\n").replace(/\s+/g, " ")
}

test("C4: the failed-build text says what failure means for the site", () => {
  const text = failedBuildSection()
  assert.match(text, /\b(type|code)\b/i, "what kind of error stops the build")
  assert.match(
    text,
    /(not|n't|never|nothing)\b[^.]{0,40}\b(deploy|publish|live|updat|chang|replac)|\b(build|deploy)\b[^.]{0,20}\bstops\b|\b(previous|last|old)\b[^.]{0,30}\b(version|deploy|site)/i,
    "that the site is not deployed or the build stops",
  )
})

test("C4: the failed-build text says how to see the error, locally and on Netlify", () => {
  const text = failedBuildSection()
  assert.match(text, /npm run build/)
  assert.match(text, /Netlify/)
  assert.match(text, /\blogs?\b/i)
})

const SECURITY_HEADERS = {
  "Strict-Transport-Security": "max-age=63072000",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=(), payment=(), usb=()",
}

const csp = (dev: boolean) =>
  [
    "default-src 'self'",
    `script-src 'self' 'unsafe-inline'${dev ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self'",
    "font-src 'self'",
    `connect-src 'self'${dev ? " ws:" : ""}`,
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join("; ")

test("C5: security headers and image formats are unchanged in production and development", () => {
  for (const mode of ["production", "development"]) {
    const config = loadConfig({ NODE_ENV: mode })
    assert.deepEqual(config.headers.map((rule) => rule.source), ["/:path*"], mode)
    assert.deepEqual(
      Object.fromEntries(config.headers[0].headers.map((h) => [h.key, h.value])),
      { "Content-Security-Policy": csp(mode === "development"), ...SECURITY_HEADERS },
      mode,
    )
    assert.deepEqual(config.images.formats, ["image/avif", "image/webp"], mode)
    assert.ok(!config.images.remotePatterns?.some((p) => p.hostname?.includes("*")), "wildcard image host")
  }
})
