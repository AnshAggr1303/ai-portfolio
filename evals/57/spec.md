# Eval spec: #57 Accessibility checks with axe in e2e

Mode: new
Source: issue #57, docs/design-spec.md, CLAUDE.md "Design rules"

## Criteria

| Id | Criterion (checkable) | Suites |
| --- | --- | --- |
| C1 | `@axe-core/playwright` is in `devDependencies` with an exact version (no `^` or `~`), matching `package-lock.json`, and not in `dependencies` | correctness |
| C2 | `e2e/a11y.spec.ts` runs axe on `/`, on `/chat` with the projects card open, and on the 404 page, each at 1280 and 375 px, and fails on any serious or critical violation | correctness, e2e |
| C3 | axe finds no serious or critical violation on those three pages at 1280 and 375 px, also with reduced motion and without WebGL2 | edge, e2e |
| C4 | Every rule or element that any non-eval test disables or excludes from axe (`disableRules`, `exclude`, `rules: {..: {enabled: false}}`) has a comment on the same or preceding line giving the reason. The `color-contrast` rule is not disabled for a whole page without such a reason | correctness, edge |
| C5 | Every interactive glass card or glass button reachable on `/` and in chat (quick-question buttons, project cards, filter tabs, contact and resume actions, internship card links, photos controls, More rows, composer and send) can be reached with Tab (arrow keys are allowed inside a tablist or radiogroup), activated with Enter or Space, and shows a visible focus indicator when focused by keyboard | edge, e2e |
| C6 | Opening a project sheet or the More drawer by keyboard moves focus into it, Escape closes it, and focus returns to the control that opened it | edge, e2e |
| C7 | Nothing else breaks: no sideways overflow at 375 px, demo mode works, and existing tests pass | edge, e2e |

A "visible focus indicator" means a screenshot of the control and its surroundings (a few px of
margin) changes clearly between unfocused and keyboard-focused, or a computed outline / box-shadow
appears on the control or an ancestor. Glass hulls must not get CSS borders, shadows or outlines
(CLAUDE.md), so do not require the indicator to be on a particular element. Glass redraws every
frame: use reduced motion, or tolerances, when comparing screenshots.

## Interface (what tests may rely on; the builder must provide exactly these)

- Files and exports: `e2e/a11y.spec.ts`
- Routes: `/`, `/chat`, any unknown path for the 404 page. The projects card opens the same way the
  existing e2e tests open it.
- data-testid / aria labels: existing only (see the current e2e tests)
- Content fields: none. Tests must not hard-code the demo owner's names or project titles: the
  template CI job runs them against the sample content.

## Out of scope

WCAG items axe rates minor or moderate. Screen-reader testing.

## Changes after lock
(none)
