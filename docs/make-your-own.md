# Make your own

Seven steps from this repo to your own portfolio. You only edit `content/`, `public/` and
`portfolio.config.ts`.

1. [Get the code](#1-get-the-code)
2. [Run the setup](#2-run-the-setup)
3. [Write your profile](#3-write-your-profile)
4. [Add your projects](#4-add-your-projects)
5. [Fill in the rest](#5-fill-in-the-rest)
6. [Make it look like yours](#6-make-it-look-like-yours)
7. [Clean up and deploy](#7-clean-up-and-deploy)

## 1. Get the code

You need Node.js 20.19+ or 22.13+. Fork the repo on GitHub, then clone your fork:

```bash
git clone https://github.com/<you>/ai-portfolio.git
cd ai-portfolio
npm install
```

## 2. Run the setup

Get a free key from [Google AI Studio](https://aistudio.google.com/apikey), then:

```bash
npm run setup
npm run dev
```

Setup asks for your name, role, email, links and key. It asks before replacing anything, then:

- replaces `content/` with a sample portfolio that already has your answers in it
- copies sample pictures, card art and a sample resume to `public/me/`
- points the logo in `portfolio.config.ts` at `public/me/logo.svg`
- on its first run, deletes the original owner's pictures and resume from `public/` and `assets/`
- writes your key to `.env.local`, which git ignores
- offers to remove the agent tooling the repo was built with (Enter removes it, `n` keeps it)

Open http://localhost:3000.

![Landing page after setup, showing the new first name and the sample logo](screenshots/guide-landing.png)

While `npm run dev` is running, restart it after editing `content/`. Mistakes are reported with the
file and field, for example `content/profile.md: location: Required`.

## 3. Write your profile

Edit `content/profile.md`. The fields between the `---` lines fill the profile, contact, resume and
availability cards. The text below them is your bio.

- Put your photo in `public/me/` and set `photo: /me/your-photo.webp`.
- Put your resume PDF and a preview picture of it there too, then update `resume`.
- `links` appear on the contact card in the order written.
- All fields are required except `age`.

Pictures and files must be in `public/`. The site does not load them from other hosts.

![Profile card in the chat with sample photo, bio and tags](screenshots/guide-profile.png)

## 4. Add your projects

One file per project in `content/projects/`. Files are shown in name order, so number them.

```markdown
---
slug: my-project
title: My Project
category: ai            # ai, data or saas (the filter tabs)
label: AI App           # shown on the card
icon: map               # mic, waves, receipt, package, map, calendar, chart or code
stack: [TypeScript, Next.js]
year: "2026"
repo: https://github.com/you/my-project   # optional
live: https://my-project.example.com      # optional
art:                    # optional, the logo on the card
  dark: /me/my-project-dark.svg
  light: /me/my-project-light.svg
media:
  poster: /me/my-project.webp
  images:
    - { src: /me/my-project-screen.webp, alt: Main screen }
---
What it does, why you built it and how it went.
```

`media.video` and `credits` are optional too.

### Card art

`art` gives a project card its own logo in place of the `icon`. Make two SVG files, each 265 × 378
(`viewBox="0 0 265 378"`) with one line logo:

- `dark`: a near-white logo (`#f8fafc`) on a solid black background. The card shows only the bright
  parts, so black disappears into the glass.
- `light`: the same logo in black on a solid white background, for the light theme.

Draw the logo in the lower part, centred around x 132, y 253, and about 170 wide. The glass card
crops to the bottom 265 × 265 square. Leave text out of the file: the title and category are real
text on the card.

The quickest start is to copy `public/me/card-art-dark.svg` and `card-art-light.svg`, which the sample
projects share, and change the lines. Without `art`, the card shows its `icon`.

![Three sample project cards with filter tabs](screenshots/guide-projects.png)

## 5. Fill in the rest

The sample text in these files is about a made-up person, so go through all of them.

| File | What it holds |
| --- | --- |
| `content/experience.md` | Your roles |
| `content/skills.yml` | Skill groups. Icon names are listed in `app/components/ui/skills.tsx` |
| `content/fun.md` | Adventures and their photos |
| `content/quick-questions.yml` | The questions in the More drawer |
| `content/knowledge/*.md` | How the chat should talk, and extra facts it may use |
| `content/chat.yml` | Ready-made replies under the cards, and notes about what each card showed |

In `content/knowledge/`, a file with `type: system` is an instruction sent with every question. Other
files are facts the chat looks up when they match the question. `{{name}}` and `{{firstName}}` are
filled in from your profile.

Your profile, projects, experience, skills and adventures already reach the chat, so there is no
need to repeat them. The chat is told not to invent facts: if visitors will ask about something,
write it down.

## 6. Make it look like yours

Everything here is in `portfolio.config.ts`.

**Logo.** Replace `public/me/logo.svg`, or point `logo.light` and `logo.dark` at your own files. The
pages and the link preview use `dark`. The favicon and Apple touch icon use `light` on a white tile,
so it has to show up on white.

**Default theme.** `defaultTheme` is `"dark"` or `"light"`: the theme for visitors with no `theme`
cookie. The light look is not built yet, so for now both render the dark design.

**Theme preset.** Pick the accent colour:

```ts
accentPreset: "violet", // "blue" (default), "violet" or "teal"
```

| Preset | Bubbles and buttons | Links |
| --- | --- | --- |
| `blue` | `#0071e3` | `#3b82f6` |
| `violet` | `#7c3aed` | `#a78bfa` |
| `teal` | `#0f766e` | `#2dd4bf` |

It colours links, your own chat bubbles, the send buttons and other main buttons, the selected row
in the More drawer and keyboard focus rings. The background, the cursor trail and the icon colours
of the tiles and chips stay the same in every preset.

To change a preset's colours, edit its block in `app/globals.css`. Keep the bubble colour dark
enough for white text and the link colour light enough to read on the dark background.

**Repo link.** Set `repoUrl` to your fork. Setup leaves it pointing at the original, and the
"GitHub Repo" button uses it.

**Sections.** Set one to `false` in `sections` to hide its buttons and stop the chat showing its
card.

**Page title.** It is "Your Name - AI Portfolio" unless you set `siteTitle`.

## 7. Clean up and deploy

The original owner's photos and drawn logo are **not** licensed for reuse (see [LICENSE](../LICENSE)).
Setup deletes them on its first run. The screenshots of the original demo are still in `docs/`,
including `landing-1280.png` and `landing-375.png`, which show the drawn logo, so remove them before
you publish:

```bash
rm docs/screenshots/{app,cards,landing}-*
```

The `README.md` displays some of them, so replace it with your own. Leave the `public/placeholder*`
files: a test uses them.

Check that it builds, then commit and push:

```bash
npm run build
git add -A
git commit -m "feat: my portfolio"
git push
```

### If the build fails

A failed build means something in the code or in `content/` is wrong, such as a type error or a
missing field. The build stops and the new version is not deployed. On Netlify, a site that is
already live keeps showing its last successful deploy.

To see the error:

- **On your computer:** run `npm run build`. The error near the end of the output names the file.
- **On Netlify:** open your site, go to **Deploys**, click the failed deploy and read its log.

Fix the file it names, run `npm run build` again, then commit and push.

### Tests and deploying

`npm test` and `npx playwright test` work with your content as well as the demo's, and the CI
workflow in `.github/` runs them on your fork. CI checks them against the sample content, so very
different content (a single project, say) may still trip a test that needs more.

On [Netlify](https://app.netlify.com), import your repository as a new site and add
`GEMINI_API_KEY_1` under its environment variables. The key in `.env.local` stays on your computer.
You can add `GEMINI_API_KEY_2` to `GEMINI_API_KEY_6` to spread the free-tier limits.

Without a key the site still works, and the chat answers open questions with this:

![Chat in demo mode, explaining that no AI key is set up yet](screenshots/guide-demo.png)

Embeddings for the chat are made when the first question arrives, so there is nothing else to run.
If you want them saved in the repo, `npm run precompute-embeddings` writes them using your key.
