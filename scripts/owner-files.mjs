// What a clone should not end up with. `npm run setup` removes these, and
// scripts/check-template.mjs proves that it did. Paths are relative to the repo root.
import { existsSync, readdirSync } from "node:fs"
import { join } from "node:path"
import { fileURLToPath } from "node:url"

const root = join(fileURLToPath(import.meta.url), "..", "..")

const projectPictures = [
  "aarogya-ai-1", "aarogya-ai-2", "aarogya-ai-3", "aarogya-ai-main",
  "datai-1", "datai-2", "datai-3", "datai-main",
  "exam-guard-1", "exam-guard-2", "exam-guard-3", "exam-guard-main",
  "floatchat-1", "floatchat-2", "floatchat-3", "floatchat-main",
  "mujeats-1", "mujeats-2", "mujeats-3", "mujeats-main",
  "reconai-1", "reconai-2", "reconai-3", "reconai-main",
  "smart-inventory-1", "smart-inventory-2", "smart-inventory-3", "smart-inventory-main",
  "study-buddy-1", "study-buddy-2", "study-buddy-3", "study-buddy-4", "study-buddy-5", "study-buddy-main",
]

// The demo owner's pictures and documents (see LICENSE). Listed by name rather than "all of public/",
// so that setup never takes a file the repo did not ship with.
export const OWNER_PATHS = [
  "assets",
  "public/brand",
  "public/projects",
  "public/Ansh_Agrawal_CV_P-1.webp",
  "public/Ansh_Agrawal_CV_P.pdf",
  "public/ansh-logo.webp",
  "public/kedarnath.webp",
  "public/profile.webp",
  "public/projects",
  ...projectPictures.map((name) => `public/${name}.webp`),
]

// Eval suites sit next to the app's own tests, and each new issue adds more, so they are looked up
const evalSuites = ["tests", "e2e"].flatMap((folder) =>
  existsSync(join(root, folder))
    ? readdirSync(join(root, folder))
        .filter((name) => name.startsWith("eval-"))
        .map((name) => `${folder}/${name}`)
    : [],
)

// The agent tooling this repo was built with. The site does not use any of it.
export const TOOLING_PATHS = [
  ".claude",
  "CLAUDE.md",
  "KIT-README.md",
  "backlog",
  "evals",
  "scripts/create-issues.mjs",
  "scripts/eval-lock.mjs",
  "scripts/overnight.sh",
  ...evalSuites,
]
