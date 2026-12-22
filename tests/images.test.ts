import assert from "node:assert/strict"
import { existsSync, readFileSync, readdirSync } from "node:fs"
import { join } from "node:path"
import { test } from "node:test"
import { content } from "../generated/content"
import config from "../portfolio.config"

const publicDir = join(__dirname, "..", "public")

// A renamed or converted file otherwise only shows up as a broken picture in the browser
test("every local image named in content/ and the config exists in public/", () => {
  const sources = [
    content.profile.photo,
    content.profile.resume.preview,
    config.logo.light,
    config.logo.dark,
    ...content.fun.photos.map((photo) => photo.src),
    ...content.projects.flatMap((project) => [
      project.media.poster,
      ...project.media.images.map((image) => image.src),
    ]),
  ]
  const missing = sources.filter((src) => src.startsWith("/") && !existsSync(join(publicDir, src)))
  assert.deepEqual(missing, [])
})

// The build doesn't notice a path written as a string. In CI's template job public/ holds only
// what a stranger gets, so this fails on code that names one of the owner's files.
test("every file path written into the code exists in public/", () => {
  const root = join(publicDir, "..")
  const files = readdirSync(join(root, "app"), { recursive: true, encoding: "utf8" })
    .filter((file) => /\.(tsx?|css)$/.test(file))
    .map((file) => join("app", file))
  const missing: string[] = []
  for (const file of [...files, "portfolio.config.ts", "next.config.js"]) {
    const code = readFileSync(join(root, file), "utf8")
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/^\s*\/\/.*$/gm, "")
    for (const [, path] of code.matchAll(/["'`(](\/[\w./-]+\.(?:webp|png|jpe?g|svg|gif|avif|ico|pdf|mp4|webm))\b/g)) {
      if (!existsSync(join(publicDir, path))) missing.push(`${file}: ${path}`)
    }
  }
  assert.deepEqual(missing, [])
})
