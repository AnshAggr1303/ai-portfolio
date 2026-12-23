# AI Portfolio

A developer portfolio you talk to. Visitors ask questions in a chat, and the answer comes back as
text from Google Gemini, or as a card with your projects, skills, resume or contact links.

It is also a template: everything about the person lives in `content/` and `portfolio.config.ts`,
so you can [make it your own](docs/make-your-own.md) without touching a component.

**[Live demo](https://anshagrawal.netlify.app)**
&nbsp;·&nbsp; [Make your own](docs/make-your-own.md)
&nbsp;·&nbsp; [How it works](#how-it-works)

## Screenshots

![Landing page: a drawn logo, the heading "AI Portfolio", a question box and five shortcut tiles](docs/screenshots/app-landing.png)

![Chat view: project cards with All, AI, Data and SaaS filters](docs/screenshots/app-projects.png)

![Chat view: profile card with photo, bio and tags](docs/screenshots/app-profile.png)

## Features

- **Chat first.** Ask anything, or start from a tile, a quick chip or the More drawer.
- **Cards in the conversation.** Profile, projects, skills, contact, resume, adventures and
  availability. Keywords in the question pick the card; other questions go to the model.
- **Answers from your own content.** The chat's instructions and knowledge base are generated from
  `content/` when the site is built.
- **Dark glass design.** Glass surfaces and tilting project cards drawn with WebGL2, with a CSS
  fallback, and a cursor trail on the landing page. Reduced motion is respected.
- **Three accent presets** (blue, violet, teal), and any section can be switched off.
- **Works without a key.** The cards still work and the chat says it is in demo mode.
- **Careful with your quota.** Up to six Gemini keys in rotation, 20 requests a minute per visitor
  and size limits on every request.
- **Link preview and icons** drawn from your logo.

## Stack

| Area | What is used |
| --- | --- |
| Framework | Next.js 16 (App Router), React 19, TypeScript |
| Styling and motion | Tailwind CSS, Framer Motion, Radix UI, Lucide icons |
| Glass | [tactile-glass-ui](https://github.com/uixninja/tactile-glass-ui) |
| AI | Google Gemini through `@google/generative-ai`, for chat and embeddings |
| Content | Markdown and YAML, checked with Zod |
| Tests | Node test runner and Playwright |
| Hosting | Netlify |

## Quick start

You need Node.js 20.19+ or 22.13+, and a free
[Gemini API key](https://aistudio.google.com/apikey).

```bash
git clone https://github.com/AnshAggr1303/ai-portfolio.git
cd ai-portfolio
npm install
npm run setup   # asks your name, role, links and key; replaces content/ with a sample
npm run dev     # http://localhost:3000
```

`npm run setup` asks before it replaces anything. On its first run it also deletes the demo owner's
pictures, and it offers to remove the [agent tooling](#how-this-was-built). To run the demo as it is, skip it and put your key
in `.env.local` yourself.

The full walk-through is in [docs/make-your-own.md](docs/make-your-own.md).

## Deploy

### Netlify

[![Deploy to Netlify](https://www.netlify.com/img/deploy/button.svg)](https://app.netlify.com/start/deploy?repository=https://github.com/AnshAggr1303/ai-portfolio)

The button copies the repo into your GitHub account and asks for `GEMINI_API_KEY_1`
([get a free key](https://aistudio.google.com/apikey)). Without a key the site still builds and runs:
the cards work, and the chat says it is in demo mode. Add the key later in Netlify's environment
variables and redeploy.

The copy starts with the demo owner's content. [Replace it](docs/make-your-own.md) before you share
your site.

### Vercel

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2FAnshAggr1303%2Fai-portfolio)

Add `GEMINI_API_KEY_1` in the project's environment variables and redeploy.

## Environment variables

Locally these go in `.env.local`, which git ignores. On a host, add them in its settings.

| Name | Needed | Use |
| --- | --- | --- |
| `GEMINI_API_KEY_1` | For AI answers | Your Gemini key |
| `GEMINI_API_KEY_2` to `GEMINI_API_KEY_6` | No | More keys to rotate through |

## How it works

### Pages and the chat route

```mermaid
flowchart TD
  landing["/ (landing page)"] -->|"/chat?query=..."| chat["/chat (chat view)"]
  chat --> intent{"Keywords ask for a card?"}
  intent -->|yes| card["Show the card at once"]
  card -->|"follow-up line"| api
  intent -->|no| api["POST /api/chat"]

  api --> limit{"Under 20 a minute for this IP?"}
  limit -->|no| r429["429 with Retry-After"]
  limit -->|yes| valid{"Valid and within size limits?"}
  valid -->|no| bad["400 or 413"]
  valid -->|yes| key{"Any Gemini key set?"}
  key -->|no| demo["Demo reply"]
  key -->|yes| rag["RAGService"]
  rag -->|"card follow-up"| cache["Cached line per card type, else the line from content/"]
  rag -->|"question"| retrieve["Find the closest documents, then ask Gemini"]
  cache -.->|"generated in the background the first time"| rotation
  retrieve --> rotation["API key manager"]
  rotation --> gemini[("Gemini API")]
```

The site also serves `/icon`, `/apple-icon` and `/opengraph-image`, drawn from your logo.

### Key rotation

```mermaid
flowchart TD
  call["Gemini call"] --> pick{"A key free? Round-robin over keys 1 to 6"}
  pick -->|no| exhausted["Give up: all keys exhausted"]
  pick -->|yes| send["Send the request"]
  send -->|success| done["Return the answer"]
  send -->|"429, per minute"| cool["Rest this key for 60 s"]
  send -->|"429, daily quota"| day["Rest this key until midnight UTC"]
  send -->|"401 or 403"| dead["Drop this key until restart"]
  send -->|"other error"| retry["Count it, stop after 3"]
  cool --> pick
  day --> pick
  dead --> pick
  retry --> pick
```

A key also counts as busy after 15 calls in a minute or 1500 in a day. The rotation and the visitor
limit are held in memory, so each server instance keeps its own count. For exact limits across
instances, plug a shared store into `RateLimitStore` in `app/lib/rateLimit.ts`.

### Content build

```mermaid
flowchart LR
  content["content/*.md and *.yml"] --> script["scripts/generate-content.mjs, checks every file"]
  vectors["content/knowledge.embeddings.json (optional)"] --> script
  script --> data["generated/content.ts"]
  script --> knowledge["generated/chat-knowledge.ts (server only)"]
  data --> ui["Pages and cards"]
  data --> route["/api/chat"]
  knowledge --> route
  config["portfolio.config.ts"] --> ui
```

The script runs on `npm install`, `npm run dev`, `npm run build` and `npm test`. A mistake in
`content/` stops it with the file and field named. Documents without a saved embedding are embedded
when the first question arrives.

## Development

```bash
npm run lint
npx tsc --noEmit
npm run build
npm test
npx playwright install chromium   # once
npx playwright test
npm run lighthouse                # mobile score budget, see docs/lighthouse.md
```

Some tests expect the demo content, so they may need changes after you replace it.

## How this was built

Claude Code agents built much of this repo by working through a backlog of GitHub issues:

- An **orchestrator** takes the next open issue and passes it from one agent to the next.
- **Eval agents** write tests for it first, without seeing any implementation, and the tests are
  locked ([how the evals work](evals/README.md)).
- A **builder** writes the code on its own branch and opens a pull request. It may not edit the
  locked tests.
- A **judge** runs the checks, scores the pull request and passes or fails it. Only a pass with green
  CI is merged.

The tooling stays here to show how. The site does not use it, and `npm run setup` offers to remove it
from your copy. The agent definitions are in [`.claude/`](.claude/).

| Path | What it is |
| --- | --- |
| `CLAUDE.md` | The rules every agent session reads first |
| `KIT-README.md` | Notes on the kit that started the overnight build |
| `backlog/` | The planned issues, with dependencies and "Done when" lists |
| `scripts/create-issues.mjs` | Turns the backlog into GitHub labels and issues |
| `scripts/overnight.sh` | Runs the orchestrator in fresh sessions until the backlog is done |
| `.claude/` | The orchestrator, builder, eval and judge agents |
| `evals/`, `scripts/eval-lock.mjs`, `tests/eval-*`, `e2e/eval-*` | Locked tests each issue is graded against |

## Credits

- [tactile-glass-ui](https://github.com/uixninja/tactile-glass-ui) by
  [uixNinja](https://github.com/uixninja), MIT licence: the glass surfaces and project cards.

## Licence

The code is [MIT](LICENSE). The owner's photos and drawn logo are **not** licensed for reuse:
remove them from your copy ([how](docs/make-your-own.md#7-clean-up-and-deploy)).
