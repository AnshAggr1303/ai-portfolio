// Measures the first-load JavaScript of "/" and "/chat" for docs/bundle-size.md: builds the app in
// the given folder, serves it, loads each route in a fresh light-theme browser until the network is
// idle, and adds up the gzipped size of every script that arrived.
//
//   node scripts/measure-js.mjs [folder of the app, default: this one]
import { execFileSync, spawn } from "node:child_process"
import { resolve } from "node:path"
import { gzipSync } from "node:zlib"
import { chromium } from "@playwright/test"

const dir = resolve(process.argv[2] ?? ".")
const port = 3170
const base = `http://localhost:${port}`
// The build collects page data and wants a key to exist; nothing is sent to Gemini
const env = { GEMINI_API_KEY_1: "placeholder", ...process.env, NEXT_TELEMETRY_DISABLED: "1" }

execFileSync("npm", ["run", "build"], { cwd: dir, env, stdio: "inherit" })
// Its own process group, so that stopping it also stops what npx started
const server = spawn("npx", ["next", "start", "-p", String(port)], { cwd: dir, env, stdio: "ignore", detached: true })
let browser

try {
  for (let tries = 0; ; tries++) {
    if (await fetch(base).then((r) => r.ok, () => false)) break
    if (tries === 120) throw new Error("the server did not start")
    await new Promise((done) => setTimeout(done, 500))
  }

  browser = await chromium.launch()
  for (const route of ["/", "/chat"]) {
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 } })
    await context.addCookies([{ name: "theme", value: "light", url: base }])
    const page = await context.newPage()
    const scripts = new Map()
    page.on("response", (response) => {
      if (/javascript/.test(response.headers()["content-type"] ?? "")) scripts.set(response.url(), response.body())
    })
    await page.goto(base + route)
    await page.waitForLoadState("networkidle")
    let bytes = 0
    for (const body of scripts.values()) bytes += gzipSync(await body).length
    console.log(`${route}: ${(bytes / 1000).toFixed(1)} kB in ${scripts.size} scripts`)
    await context.close()
  }
} finally {
  await browser?.close()
  process.kill(-server.pid)
}
