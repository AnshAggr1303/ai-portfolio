# Eval spec: #69 Classic theme: project carousel, detail sheet and More drawer

Mode: new
Source: issue #69, docs/themes-spec.md, docs/reference/classic/{projects,detail,more}.jpg (screenshots
1211 px wide), original code on `origin/main`. "Needs: #P207" is an unfilled placeholder; the card art
it refers to shipped in #71.

## Criteria

"Light" = cookie `theme=light`. Compare colours and sizes with tolerance, never pixel equality.

| Id | Criterion (checkable) | Suites |
| --- | --- | --- |
| C1 | Light carousel as in projects.jpg: "My Projects" heading, black portrait cards 265 × 378 px (±4) with rounded corners in one horizontal row, no category filter chips, no tilt, no glass. Category label and title are real white text at the top left of each card. | correctness, e2e |
| C2 | Each light card's image is the project's `art.dark` file (`/projects/<slug>-dark.svg`) covering the card. A project without `art` still gets a black card with its label and title. | correctness, edge |
| C3 | Round "Scroll left" / "Scroll right" arrows below the row at the right: left disabled at the start, right scrolls the row, right disabled at the end. At 375 the row swipes and the page does not scroll sideways. | correctness, edge, e2e |
| C4 | Clicking a light card (or Enter/Space on it) opens a DARK detail sheet as in detail.jpg: near-black sheet, round light close button at top right, label and big title, a slightly lighter grey panel holding year, description and "Technologies" chips, then "Links" (GitHub / Live, only those the project has), then the project images. White text with at least 4.5:1 contrast. | correctness, e2e |
| C5 | Escape, the "Close" button and a click outside close the sheet; focus returns to the card; page scrolling is locked while open and restored after; it can be reopened. | correctness, edge, e2e |
| C6 | Light More drawer as in more.jpg: white/near-white sheet with grab bar, "More Options", "Choose what you'd like to explore", round close button, category headers with a tinted rounded icon square and bold title, each question its own rounded light row (gap between rows) with a chevron, footer "Drag down or tap outside to close". The page behind is dimmed and blurred. | correctness, e2e |
| C7 | Every drawer row from `moreQuestions` is present in light and clicking it sends that question and closes the drawer; a double click sends it once; close button, Escape and tapping outside work; the list scrolls to the last row at 1280 and 375. | correctness, edge, e2e |
| C8 | Dark theme unchanged (glass cards, filter chips, dark drawer). Switching theme with projects on screen swaps the look and keeps the messages; light shows every project even if a filter was chosen in dark. | edge, e2e |
| C9 | Light has no `canvas` or `[data-glass="webgl"]` in carousel, sheet or drawer; no console or hydration errors at 1280 and 375, without a real key; axe finds no serious violations; `prefers-reduced-motion` respected; data comes from `content/` (starter content has art and renders). | edge, e2e |

## Interface (what tests may rely on; the builder must provide exactly these)

- Routes: `/`, `/chat?query=...`. Cookie `theme`, attribute `html[data-theme]`, `data-testid="theme-switch"`.
- Carousel: `data-testid="projects-reply"`, `data-testid="project-row"`; each card is a button named
  `Open <title>`; its art `<img>` has `data-testid="project-art"`; arrows "Scroll left", "Scroll right".
- Sheet: a dialog named with the project title; button "Close"; links named "GitHub" and "Live".
- Drawer: dialog "More options"; button "Close"; `data-testid="more-overlay"`, `more-sheet`, `more-list`;
  rows are buttons named by their label. `moreQuestions` from `app/constants/quickQuestions.ts`.
- Content: `content/projects/*.md` (`title`, `label`, `year`, `stack`, `repo`, `live`, `media`, `art`).

## Testing notes

- Never call Gemini: mock `/api/chat` with `page.route` (see e2e/more.spec.ts, e2e/projects.spec.ts).
- WebGL is software-drawn on CI and slow: tests that open dark glass screens need `test.setTimeout(180_000)`.
- Compare painted colour channels, not colour strings.

## Out of scope

Profile, skills, contact, resume and fun cards (#68); lazy loading of glass code and network checks (#70);
new project content.

## Changes after lock
- Dispute review, `e2e/eval-69.spec.ts` only, criteria unchanged. C3: the swipe is now real touch events
  (`Input.dispatchTouchEvent`), checked against a plain div first, because `synthesizeScrollGesture`
  scrolls nothing on the CI runners. C1: waits for the chat to stop moving and reads all card tops at
  once. C4: 30 s per sheet image, and a failure prints the image's state. C8: 60 s for each wait while
  software WebGL draws the dark page.
