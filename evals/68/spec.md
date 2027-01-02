# Eval spec: #68 Classic theme: profile, skills, contact, resume and fun cards

Mode: new
Source: issue #68, docs/themes-spec.md, docs/reference/classic/{profile,skills,contact,resume,fun}.jpg
(screenshots 1211 px wide), original code on `origin/main` (`app/components/ui/`).

## Criteria

"Light" = cookie `theme=light`. Compare colours and sizes with tolerance, never pixel equality.

| Id | Criterion (checkable) | Suites |
| --- | --- | --- |
| C1 | Light profile card as in profile.jpg: square photo (about 420 px at 1280, rounded corners) beside the text; name large and bold; "<age> years old", a dot, location; role semibold; the tagline (`content.profile.tagline`) in grey under the role; bio; tags as light grey pills. Stacks in one column at 375. | correctness, e2e |
| C2 | Light skills card as in skills.jpg: big "Skills & Expertise" heading, each group with icon and title, every skill a dark navy chip (near #1f2937) with near-white text and small rounded corners (radius clearly less than half its height, about 8 px), with its icon. | correctness, e2e |
| C3 | Light contact card as in contact.jpg: a flat light grey (near #f3f4f6) rounded panel with "Contacts" heading, handle at the right (below on 375), blue email, then the social links in a row. No tilt and no glass. Email and links open the same targets as dark. | correctness, e2e |
| C4 | Light resume card as in resume.jpg: preview image flush to the card's top and side edges, below it a light grey panel with "<name>'s Resume", description, "<type> • Updated <date> • <size>" and a round black download button. Button and card download the same file as dark. No tilt and no glass. | correctness, e2e |
| C5 | Light fun card as in fun.jpg: the title heading, then a flat light grey rounded panel with about 24 to 32 px padding around the rounded photos. Clicking a photo opens the full-size view and "Close photo" closes it. No tilt and no glass. | correctness, e2e |
| C6 | All five cards take every value from `content/` (no hard-coded personal text in components). With `examples/starter-content` they render in both themes. Missing optional data (no age, one link, photo without caption, unknown skill icon) does not break them. | correctness, edge |
| C7 | Every card opens in both themes at 1280 and 375 with no console or hydration errors, no sideways page scroll, without a real key; long text wraps inside the card. Light cards have no `canvas` or `[data-glass="webgl"]`. Axe finds no serious violations on the light cards. | edge, e2e |
| C8 | Dark theme cards are unchanged. Switching theme with a card on screen swaps its look and keeps the messages. | edge, e2e |

## Interface (what tests may rely on; the builder must provide exactly these)

- Routes: `/`, `/chat?query=...`. Cookie `theme`, attribute `html[data-theme]`, `data-testid="theme-switch"`.
- `data-testid`: `profile-card`, `skill-chip`, `contact-card`, `resume-card` (existing names, in both themes),
  `adventure-card` (the fun panel, both themes). New: `skills-card` on the skills root, both themes.
- Buttons: "Download resume", "Close photo"; contact email and each social name are buttons.
- The profile photo's `alt` is the profile name; the resume preview's `alt` is "Resume Preview".
- Content: `content/profile.md` (incl. `tagline`), `content/skills.yml`, `content/fun.md`.

## Testing notes

- Never call Gemini: mock `/api/chat` with `page.route` (see e2e/eval-67*.spec.ts for how cards are opened).
- Starter content: unit tests may read `examples/starter-content/`; do not overwrite `content/`.
- WebGL is software-drawn on CI and slow: tests that open dark glass screens need `test.setTimeout(180_000)`.
- Compare painted colour channels, not colour strings (Chromium may report `color(srgb ...)`).

## Out of scope

Project carousel, detail sheet, More drawer (#69); lazy loading of glass code and network checks (#70);
internship card; the theme helper (#70).

## Changes after lock
(none)
