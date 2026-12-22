// The favicon, touch icon and link preview are drawn from the logo in portfolio.config.ts
import assert from "node:assert/strict"
import { test } from "node:test"
import AppleIcon from "../app/apple-icon"
import Icon from "../app/icon"
import { logoImage } from "../app/lib/logoImage"
import { siteDescription, siteTitle } from "../app/lib/siteMetadata"
import OpenGraphImage from "../app/opengraph-image"
import { content } from "../generated/content"

// Width and height sit at fixed places in a PNG's header
const sizeOf = (png: Buffer) => [png.readUInt32BE(16), png.readUInt32BE(20)]

test("title and description come from content/profile.md", () => {
  const { name, role, tagline } = content.profile
  assert.equal(siteTitle, `${name} - AI Portfolio`)
  assert.equal(siteDescription, `${role}. ${tagline}`)
})

test("icons and the link preview are PNGs of the right size", async () => {
  for (const [draw, size] of [
    [Icon, [96, 96]],
    [AppleIcon, [180, 180]],
    [OpenGraphImage, [1200, 630]],
  ] as const) {
    const response = await draw()
    assert.equal(response.headers.get("content-type"), "image/png")
    assert.deepEqual(sizeOf(Buffer.from(await response.arrayBuffer())), size)
  }
})

// `npm run setup` points the logo at an SVG
test("an SVG logo can be drawn too", async () => {
  const data = await logoImage("/placeholder.svg", 88, 88)
  assert.deepEqual(sizeOf(Buffer.from(data.split(",")[1], "base64")), [88, 88])
})
