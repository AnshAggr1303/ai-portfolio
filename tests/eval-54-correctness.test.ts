import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { existsSync, readFileSync, unlinkSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { test } from "node:test"
import { setTimeout as sleep } from "node:timers/promises"

const root = join(__dirname, "..")

test("C1: next.config.js does not ignore type or lint errors during builds", async () => {
  const loaded = await import(join(root, "next.config.js"))
  const config = loaded.default ?? loaded
  assert.equal(typeof config, "object")
  assert.notEqual(config.typescript?.ignoreBuildErrors, true, "typescript.ignoreBuildErrors")
  assert.notEqual(config.eslint?.ignoreDuringBuilds, true, "eslint.ignoreDuringBuilds")
})

test("C1: no other Next config file in the repo root ignores build errors", () => {
  const offenders = ["mjs", "cjs", "ts", "mts", "cts"]
    .map((ext) => `next.config.${ext}`)
    .filter((file) => existsSync(join(root, file)))
    .filter((file) =>
      /\b(ignoreBuildErrors|ignoreDuringBuilds)["']?\s*:\s*true\b/.test(readFileSync(join(root, file), "utf8")),
    )
  assert.deepEqual(offenders, [])
})

const run = (args: string[]) =>
  spawnSync("npx", ["--no-install", ...args], {
    cwd: root,
    encoding: "utf8",
    timeout: 6 * 60_000,
    maxBuffer: 20 * 1024 * 1024,
    env: { ...process.env, NEXT_TELEMETRY_DISABLED: "1", FORCE_COLOR: "0" },
  })

test("C2: a type error under app/ makes next build fail and name the file", { timeout: 15 * 60_000 }, async () => {
  // A fresh checkout has no generated content, which would be a different build error
  if (!existsSync(join(root, "generated"))) {
    const generated = run(["tsx", "scripts/generate-content.mjs"])
    assert.equal(generated.status, 0, generated.stderr)
  }

  const file = join(root, "app", "eval54-type-error.ts")
  try {
    writeFileSync(file, 'export const eval54TypeError: number = "not a number"\n')

    let result = run(["next", "build"])
    // Next allows one build per directory; wait out one started by another test file
    for (let i = 0; i < 180 && /Another .*next build.* is already running/i.test(result.stdout + result.stderr); i++) {
      await sleep(2000)
      result = run(["next", "build"])
    }

    const output = result.stdout + result.stderr
    assert.equal(result.error, undefined, `build did not finish: ${result.error?.message}`)
    assert.notEqual(result.status, 0, `build succeeded despite a type error:\n${output.slice(-2000)}`)
    assert.match(output, /eval54-type-error\.ts/, `output does not name the file:\n${output.slice(-2000)}`)
  } finally {
    if (existsSync(file)) unlinkSync(file)
  }
})

// The part of the guide about a failed build: headed sections that talk about a build failing.
// Code fences are kept, but a "# comment" inside one must not count as a heading.
function failedBuildPart(): string {
  const sections: string[] = [""]
  let fenced = false
  for (const line of readFileSync(join(root, "docs", "make-your-own.md"), "utf8").split("\n")) {
    if (line.startsWith("```")) fenced = !fenced
    if (!fenced && /^#{1,6} /.test(line)) sections.push("")
    sections[sections.length - 1] += line + "\n"
  }
  const part = sections
    .filter((section) => /\bfail(s|ed|ure|ing)?\b/i.test(section) && /\bbuild/i.test(section))
    .join("\n")
  assert.ok(part, "docs/make-your-own.md has no part about a failed build")
  return part.replace(/\s+/g, " ")
}

test("C4: the guide says what a failed build means", () => {
  assert.match(
    failedBuildPart(),
    /type[- ]?(error|check|mistake)|(code|TypeScript) (error|mistake)|(error|mistake) in (the |your )?(code|types)|(not|n't|nothing( is| gets)?) (be |been |get )?(deploy|publish|go(es)? live)/i,
  )
})

test("C4: the guide says to run npm run build locally to see the error", () => {
  assert.match(failedBuildPart(), /npm run build/)
})

test("C4: the guide says to read the deploy log on Netlify", () => {
  const part = failedBuildPart()
  assert.match(part, /Netlify/)
  assert.match(part, /\blogs?\b/i)
})
