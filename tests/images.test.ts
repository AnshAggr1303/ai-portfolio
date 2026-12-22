import assert from "node:assert/strict"
import { existsSync } from "node:fs"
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
