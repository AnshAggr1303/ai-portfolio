// Keeps .env.example complete: every variable the code reads must be listed there.
import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
import { existsSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { test } from "node:test"

const root = join(__dirname, "..")

// Untracked files count too, so a new read is caught before it is committed
const codeFiles = () =>
  execFileSync(
    "git",
    ["ls-files", "-z", "--cached", "--others", "--exclude-standard", "--", "*.js", "*.mjs", "*.ts", "*.tsx"],
    { cwd: root, encoding: "utf8" },
  )
    .split("\0")
    .filter((file) => file && !/^(tests|e2e|evals)\//.test(file) && existsSync(join(root, file)))

function namesRead(source: string, file: string): string[] {
  const names: string[] = []
  const collect = (pattern: RegExp) => {
    for (const match of source.matchAll(pattern)) names.push(match[1])
  }
  collect(/process\.env(?:\?\.|\.)([A-Za-z_]\w*)/g)
  // Scripts also hand process.env on as `env`
  collect(/(?<!process\.)\benv(?:\?\.|\.)([A-Z][A-Z0-9_]*)\b/g)
  collect(/\benv(?:\?\.)?\[\s*["'`]([A-Za-z_]\w*)["'`]\s*\]/g)

  for (const [, list] of source.matchAll(/\{([^{}]*)\}\s*=\s*process\.env\b/g)) {
    for (const part of list.split(",")) {
      const name = /^\s*([A-Za-z_]\w*)/.exec(part)?.[1]
      if (name) names.push(name)
    }
  }

  // Numbered names such as [1, 2].map((n) => `KEY_${n}`)
  let numbered = false
  const lists = /\[([\d,\s]+)\]\s*\.map\(\s*\(?\s*(\w+)\s*\)?\s*=>[^`\n]*`([A-Z][A-Z0-9_]*)\$\{\2\}`/g
  for (const [, numbers, , prefix] of source.matchAll(lists)) {
    numbered = true
    for (const number of numbers.split(",")) if (number.trim()) names.push(prefix + number.trim())
  }

  // A read by variable cannot be followed, unless its names are built in the same file as above.
  // Assignments (`process.env[key] = value`) are not reads.
  if (!numbered) {
    assert.doesNotMatch(
      source,
      /process\.env\[\s*(?!["'])[^\]]+\](?!\s*=(?!=))/,
      `${file} reads process.env by a variable name; spell the name out so it can be checked`,
    )
  }
  return names
}

test(".env.example lists every process.env name the code reads", () => {
  const example = join(root, ".env.example")
  const listed = new Set(
    existsSync(example) ? Array.from(readFileSync(example, "utf8").matchAll(/^([A-Za-z_]\w*)=/gm), (m) => m[1]) : [],
  )
  const read = codeFiles().flatMap((file) => namesRead(readFileSync(join(root, file), "utf8"), file))

  assert.deepEqual(
    [...new Set(read)].filter((name) => !listed.has(name)).sort(),
    [],
    "add these to .env.example, each with a one-line comment above it",
  )
})
