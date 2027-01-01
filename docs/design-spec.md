# Design spec: dark tactile glass (approved Dec 2026)

Source of truth for every UI task. The design was approved on a canvas the agents can't open,
so everything needed is written here. Reference code: `docs/reference/`.

## Tokens
| Token | Value |
| --- | --- |
| Page background | `#141517` |
| Surface (cards without WebGL) | `rgba(27,30,33,.88)` with `inset 0 0 0 1px rgba(255,255,255,.05)` |
| Elevated (chips, inputs) | `rgba(255,255,255,.08)` |
| Text primary / secondary / muted | `#ffffff` / `#9da0a6` / `#71757e` |
| Accent (send button, user bubble) | `#0071E3` |
| Available badge (dark) | `#4ade80` on `rgba(34,197,94,.12)` |
| Radii | 8, 12, 16, 24, 28, 32 px |
| Fonts | Inter 400/500/600/700/800; JetBrains Mono 500 for stacks and years |

## Background (same on every page)
Three layers, all fixed, nothing animated:
1. `#141517`
2. Glows: `radial-gradient(32% 28% at 28% 38%, rgba(120,140,255,.16), transparent 70%)`,
   `radial-gradient(28% 30% at 72% 56%, rgba(255,255,255,.10), transparent 70%)`,
   `radial-gradient(30% 26% at 50% 82%, rgba(90,200,220,.12), transparent 70%)`,
   `linear-gradient(115deg, transparent 40%, rgba(255,255,255,.04) 50%, transparent 60%)`
3. Dot grid: `radial-gradient(rgba(255,255,255,.07) 1px, transparent 1.3px)` at `22px 22px`

## Landing
- Top-left pill "Looking for a talent?" 186x34 with green dot; top-right "GitHub Repo" 130x32 radius 10.
- Logo: the owner's drawing from `portfolio.config.ts` (`public/brand/logo-white.webp` on dark),
  132x85, no tile or card behind it, `drop-shadow(0 4px 6px rgba(0,0,0,.25))`.
- "Hey, I'm {name} 👋" 20px 600, then h1 "AI Portfolio" 72px weight 800, letter-spacing -2.5px,
  all white (no gradient, no rainbow outline).
- Input 512x62 pill, glass, blue round send button.
- 5 tiles 125x82 radius 16 in a row, gap 16: Me #329696, Projects #3E9858, Skills #856ED9,
  Fun #B95F9D, Contact #C19433 (icon colours).
- Giant faint "{first name}" watermark behind the bottom, 300px, ~3% white.
- Fluid cursor: port `docs/reference/fluid-cursor.js` exactly. Only draws while the pointer moves,
  fades in ~1.5 s, the animation loop sleeps when nothing is left, screen blend on dark,
  hue 185-265 (teal to violet), canvas blurred 16px, behind content, off with reduced motion.

## Chat
- Composer 672x54, glass, a soft white glint travelling round the border (no rainbow).
- Quick chips: About Me #007AFF, Projects #34C759, Skills #5856D6, Fun Facts #FF2D92,
  Contact #FF9500, More #8E8E93 (icon colours), "Hide quick questions" toggle above.
- User bubble `#0071E3`, white text. Back button 36 round.
- Profile card: photo 360x360 radius 16, no animated border or hover effect; name, age, location,
  role, bio, tag chips.

## Project cards (TactileCreditCard)
- 224x320, radius 24, gap 18, horizontal row with arrows (40px round) under it.
- Props: `radius={24} tilt3d maxTilt={12} auroraFlow={0} fluidAuraWidth={0} fluidBrightness={0}`;
  all other optical props default.
- Face (children, see `docs/reference/tactile-mount.jsx`): top-left project icon 26px,
  top-right category in caps 10px letter-spacing .16em; bottom: title 22px 600, stack in mono
  10px letter-spacing .18em one per line, year under it. No owner name, no contactless icon,
  no network circles.
- A project with `art` shows its line logo in place of the icon (80px square, black masked away,
  taking no layout space). See `docs/themes-spec.md`, "Project card art".
- Filter tabs All / AI / Data / SaaS (glass segmented control); cards filter in place.
- Click opens the project detail sheet; its close button is a 40px dark round button.
- Fallback without WebGL2: dark CSS card `rgba(16,16,20,.9)` with the same face.

## Glass cards (TactileGlassFx behind content)
Props: `refraction 88, thickness 88, bevelWidth 8, frost 24, dispersion 96, sheen 24, lightAngle 24,
darkness 8, rim 24, fluidBrightness 0, fluidSpeed 88, fluidScale 56, fluidAuraWidth 0, fluidCenter 0,
auroraFlow 0, hoverBrightness 200, lightTrackingStrength 100, shockwaveStrength 96`.
The hull sits absolutely behind the card's content; pointer events on the card are forwarded to it
so hover light and click ripple work while buttons stay clickable.
Tilt (same easing as TactileCreditCard: 0.12 in / 0.08 out, scale 1.03, perspective 1000px):
| Card | Radius | Max tilt |
| --- | --- | --- |
| Contacts | 24 | 12 |
| Adventure photo frame | 24 | 12 |
| Resume (8px glass frame around the preview) | 16 | 8 |
| Internship / availability | 24 | 6 |

## Other
- Skills: small dark chips `linear-gradient(180deg,#25282e,#17191d)`, icon + label, no WebGL.
- More drawer: glass sheet max-width 512, 85vh, radius 24 top, grouped rows, selected row blue.
- Adventure: photo radius 16 with a glass caption bar 56px high over its bottom.
- Glass on 4 to 6 focal elements per page at most.
- `prefers-reduced-motion`: no tilt, no cursor trail, no glints or sheens.

## Content (task 4)
```
content/profile.md          front matter: name, firstName, role, tagline, age?, location, email, links{}, photo
content/projects/*.md       front matter: slug, title, category (ai|data|saas), icon, stack[], year, repo?, live?, media{video?, poster?, images[]}, credits?
content/experience.md       list of roles
content/skills.yml          groups: [{title, icon, items[]}]
content/fun.md              adventures with photos
content/quick-questions.yml groups for the More drawer
content/knowledge/*.md      extra facts for the chat
portfolio.config.ts         siteTitle, accentPreset, logo {light, dark}, sections {fun: true, ...}
```
