# Eval spec: #71 Project card art and new card logos

Mode: new
Source: issue #71, docs/themes-spec.md §"Project card art", docs/design-spec.md §"Project cards"

## Criteria

| Id | Criterion (checkable) | Suites |
| --- | --- | --- |
| C1 | The project content schema accepts `art: { dark, light }` (both non-empty strings when `art` is given, no other keys); `art` itself is optional | correctness, edge |
| C2 | Every project in `content/projects/` has `art` pointing at `/projects/<slug>-dark.svg` and `-light.svg`, and the files exist. Memory Mesh and Sahayak have no project file yet: none is added | correctness |
| C3 | In the dark theme each project card shows its project's logo from that set, on the glass card and on the CSS fallback. The art's black card background must not cover the glass as an opaque rectangle, and the logo must not make the category, title, stack or year unreadable. Card size stays 224×320 | correctness, e2e |
| C4 | The starter template has one generic art pair (265 × 378, one line logo) used by all its projects; setup does not leave the owner's `public/projects/` art in a clone (it is listed in `OWNER_PATHS`) | correctness, edge |
| C5 | `docs/make-your-own.md` says how to make your own card art: the `art` field, 265 × 378, one line logo, dark and light files | correctness |
| C6 | The art is marked decorative (`alt=""`); the card's accessible name stays `Open <title>` | correctness, edge, e2e |
| C7 | Nothing else breaks: a project without `art` renders as before, opening a card still works, cards work at 375 px and without WebGL2, without a real key | edge, e2e |

## Interface (what tests may rely on; the builder must provide exactly these)

- `scripts/content-schema.mjs` `project`, and `Project` in `app/lib/contentTypes.ts`: `art?: { dark: string; light: string }`.
- `app/components/projects/ProjectCard.tsx` keeps its export `ProjectCard({ project, onOpen, glass })`. When the project has `art` it renders one `<img data-testid="project-art" alt="" src={project.art.dark}>` (the raw path, not a `/_next/image` URL) inside the card; without `art`, no such element.
- Starter files: `examples/starter-content/public-me/card-art-dark.svg` and `card-art-light.svg` (`viewBox="0 0 265 378"`), referenced as `/me/card-art-dark.svg` and `/me/card-art-light.svg` by every starter project.
- `scripts/owner-files.mjs`: `OWNER_PATHS` covers `public/projects`.
- e2e: open the projects reply the way `e2e/projects.spec.ts` does; cards are `role=button` named `Open <title>`.

## Out of scope

The light-theme carousel (#69), the theme switch, any change to chat knowledge or prompts.
Tests must pass both with this repo's content and with the starter content: read slugs and paths from
the content (or `generated/content`), do not hard-code the owner's projects except where C2 is about them,
and skip C2 when the content is not the owner's (as existing tests do for owner-only checks).

## Changes after lock
- `e2e/eval-71.spec.ts`: 180 s time limit for the C3 "text readable" and C6 "decorative art" tests (no assertion changes), because their normal run time reached the old limits (90 s and 30 s) and they failed at random.
