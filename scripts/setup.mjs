// `npm run setup`: turns a fresh clone into your own portfolio.
// Every question is asked before anything is written, so quitting half way changes nothing.
import { cpSync, existsSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { createInterface } from "node:readline"
import { Writable } from "node:stream"
import { fileURLToPath } from "node:url"
import { parseDocument } from "yaml"
import { loadContent } from "./load-content.mjs"
import { OWNER_PATHS, TOOLING_PATHS } from "./owner-files.mjs"

export const envFile = (key) => `GEMINI_API_KEY_1=${key}\n`

// "github.com/me" is what people type; the contact card needs a full address
function toUrl(value) {
  try {
    const url = new URL(/^https?:\/\//i.test(value) ? value : `https://${value}`)
    return url.hostname.includes(".") ? url.href : null
  } catch {
    return null
  }
}

// Edits the YAML rather than the text, so quotes or colons in an answer can't break the file
function profileText(source, { name, role, email, links }) {
  const [, frontMatter, body] = /^---\n([\s\S]*?)\n---\n([\s\S]*)$/.exec(source.replace(/\r\n/g, "\n"))
  const profile = parseDocument(frontMatter)
  const firstName = name.split(/\s+/)[0]
  const githubUser = links.GitHub && new URL(links.GitHub).pathname.split("/").filter(Boolean)[0]

  profile.set("name", name)
  profile.set("firstName", firstName)
  profile.set("role", role)
  profile.set("handle", `@${githubUser || firstName.toLowerCase()}`)
  if (email) profile.set("email", email)
  profile.set("links", links)

  return `---\n${profile.toString({ lineWidth: 0 })}---\n${body}`
}

// The title and description follow content/profile.md, so only the logo needs changing.
// The demo owner's address is not the new owner's, so it goes.
function siteConfigText(source) {
  const unowned = source.replace(/^[ \t]*siteUrl:.*\n/m, "")
  const set = (text, field, value) =>
    text.replace(new RegExp(`(\\b${field}:\\s*)"(?:[^"\\\\]|\\\\.)*"`), (_, label) => label + JSON.stringify(value))

  const text = set(unowned, "light", "/me/logo.svg")
  return set(text, "dark", "/me/logo.svg")
}

function prompter(input, output) {
  let hidden = false
  // Swallows what readline echoes while the API key is being typed
  const screen = new Writable({
    write(chunk, encoding, done) {
      if (!hidden) output.write(chunk, encoding)
      done()
    },
  })
  const terminal = Boolean(input.isTTY && output.isTTY)
  const rl = createInterface({ input, output: screen, terminal, historySize: 0 })
  const lines = rl[Symbol.asyncIterator]()

  async function ask(question, { secret = false } = {}) {
    rl.setPrompt(`${question} `)
    rl.prompt()
    hidden = secret
    const { value, done } = await lines.next()
    hidden = false
    if (done) throw new Error("Setup cancelled. Nothing was changed.")
    if (secret) output.write("\n")
    return value.trim()
  }

  // Repeats the question until `read` accepts the answer (returns something other than null)
  async function askUntil(question, read, hint, options) {
    for (;;) {
      const answer = read(await ask(question, options))
      if (answer !== null) return answer
      output.write(`${hint}\n`)
    }
  }

  const confirm = async (question) => /^y(es)?$/i.test(await ask(`${question} [y/N]`))

  return { ask, askUntil, confirm, close: () => rl.close() }
}

async function askProfile({ askUntil }) {
  const required = (answer) => answer || null
  const optionalUrl = (answer) => (answer ? toUrl(answer) : "")
  const urlHint = "That doesn't look like a web address. Try again, or press Enter to skip."

  const name = await askUntil("Your name:", required, "A name is needed.")
  const role = await askUntil("Your role (e.g. Web Developer):", required, "A role is needed.")
  const email = await askUntil(
    "Email (Enter to skip):",
    (answer) => (!answer || /^\S+@\S+\.\S+$/.test(answer) ? answer : null),
    "That doesn't look like an email address. Try again, or press Enter to skip.",
  )

  const links = {}
  for (const [label, question] of [
    ["GitHub", "GitHub link (Enter to skip):"],
    ["LinkedIn", "LinkedIn link (Enter to skip):"],
    ["Website", "Website link (Enter to skip):"],
  ]) {
    const url = await askUntil(question, optionalUrl, urlHint)
    if (url) links[label] = url
  }

  return { name, role, email, links }
}

/**
 * @param {{ root: string, input?: NodeJS.ReadableStream & { isTTY?: boolean },
 *   output?: NodeJS.WritableStream & { isTTY?: boolean } }} options
 */
export async function runSetup({ root, input = process.stdin, output = process.stdout }) {
  const starter = join(root, "examples", "starter-content")
  const content = join(root, "content")
  const pictures = join(root, "public", "me")
  const envPath = join(root, ".env.local")
  const configPath = join(root, "portfolio.config.ts")

  // public/me/ is made by setup, so without it any demo pictures here are still the owner's. Later
  // runs leave public/ alone: a file there with a demo name may by then be the user's own.
  const firstRun = !existsSync(pictures)
  // Once the tooling is gone, a CLAUDE.md or .claude/ found here is the user's own: don't offer it
  const hasTooling = TOOLING_PATHS.some(
    (path) => path !== "CLAUDE.md" && path !== ".claude" && existsSync(join(root, path)),
  )

  const prompt = prompter(input, output)
  let profile = null
  let key = null
  let removeTooling = false
  try {
    const replaceContent =
      !(existsSync(content) || existsSync(pictures)) ||
      (await prompt.confirm(
        "content/ already holds a portfolio. Replace it (and public/me/) with a fresh one made from the sample? " +
          "Anything you wrote there is lost." +
          (firstRun ? " The demo owner's pictures in public/ and assets/ are deleted too." : ""),
      ))
    if (replaceContent) profile = await askProfile(prompt)

    // The file is never read: it is either written whole or left alone
    const writeEnv =
      !existsSync(envPath) ||
      (await prompt.confirm(".env.local already exists. Replace it? Other settings in it are lost."))
    if (writeEnv) {
      key = await prompt.askUntil(
        "Gemini API key (free at https://aistudio.google.com/apikey, typing is hidden):",
        (answer) => (/^[\w.-]+$/.test(answer) ? answer : null),
        "A key is needed, without spaces or quotes.",
        { secret: true },
      )
    }

    if (hasTooling) {
      const answer = await prompt.ask(
        "Also remove the agent tooling this repo was built with (CLAUDE.md, .claude/, backlog/, evals/ " +
          "and the like)? Your site does not use it. [Y/n]",
      )
      // This deletes, so anything that is not clearly a yes keeps the files
      removeTooling = /^(y(es)?)?$/i.test(answer)
    }
  } finally {
    prompt.close()
  }

  if (profile) {
    // Build the new text first: a broken sample or config then fails before anything is removed
    const profileMd = profileText(readFileSync(join(starter, "content", "profile.md"), "utf8"), profile)
    const config = siteConfigText(readFileSync(configPath, "utf8"))

    rmSync(content, { recursive: true, force: true })
    rmSync(pictures, { recursive: true, force: true })
    // Before public/me/ is made, so a run that stops half way is still a first run
    if (firstRun) for (const path of OWNER_PATHS) rmSync(join(root, path), { recursive: true, force: true })
    cpSync(join(starter, "content"), content, { recursive: true })
    cpSync(join(starter, "public-me"), pictures, { recursive: true })
    writeFileSync(join(content, "profile.md"), profileMd)
    writeFileSync(configPath, config)
    loadContent(content)
    output.write("Wrote content/, public/me/ and portfolio.config.ts.\n")
  } else {
    output.write("Kept your content/.\n")
  }

  if (key) {
    writeFileSync(envPath, envFile(key), { mode: 0o600 })
    output.write("Wrote .env.local.\n")
  } else {
    output.write("Kept your .env.local.\n")
  }

  if (removeTooling) {
    for (const path of TOOLING_PATHS) rmSync(join(root, path), { recursive: true, force: true })
    output.write("Removed the agent tooling.\n")
  }

  output.write("\nDone. Start the site with `npm run dev`, then edit the files in content/ to make it yours.\n")
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  runSetup({ root: join(fileURLToPath(import.meta.url), "..", "..") }).catch((error) => {
    console.error(`\n${error.message}`)
    process.exitCode = 1
  })
}
