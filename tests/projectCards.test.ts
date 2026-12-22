import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { test } from "node:test"
import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { filterProjects, FILTERS } from "../app/components/projects/AllProjects"
import { CARD_PROPS, ProjectCard } from "../app/components/projects/ProjectCard"
import { latestProjectsId } from "../app/lib/latestProjects"
import { content } from "../generated/content"

test("only the newest projects reply is picked for glass", () => {
  assert.equal(latestProjectsId([]), undefined)
  assert.equal(latestProjectsId([{ id: "a", type: "skills" }]), undefined)
  const messages = [
    { id: "a", type: "projects" as const },
    { id: "b", type: "projects" as const },
    { id: "c", type: "skills" as const },
  ]
  // A later reply of another kind does not take the glass away
  assert.equal(latestProjectsId(messages), "b")
})

test("card props are the ones in the design spec", () => {
  const spec = readFileSync("docs/design-spec.md", "utf8")
  const list = spec.match(/## Project cards[\s\S]*?Props: `([^`]+)`/)![1]
  const expected = Object.fromEntries(
    [...list.matchAll(/(\w+)(?:=\{(\d+)\})?/g)].map(([, name, value]) => [name, value ? Number(value) : true]),
  )
  assert.deepEqual(CARD_PROPS, expected)
})

test("tabs filter projects by category", () => {
  assert.deepEqual(FILTERS.map((f) => f.label), ["All", "AI", "Data", "SaaS"])
  assert.equal(filterProjects(content.projects, "all").length, content.projects.length)
  for (const category of ["ai", "data", "saas"] as const) {
    const expected = content.projects.filter((p) => p.category === category)
    assert.deepEqual(filterProjects(content.projects, category), expected)
  }
})

test("server render is the fallback card with only the spec's face", () => {
  const project = content.projects[0]
  const html = renderToStaticMarkup(createElement(ProjectCard, { project, onOpen: () => {} }))
  assert.match(html, /data-glass="fallback"/)
  assert.match(html, /bg-\[rgba\(16,16,20,\.9\)\]/)
  for (const text of [project.title, project.label, project.year, ...project.stack]) {
    assert.ok(html.includes(renderToStaticMarkup(createElement("i", null, text)).slice(3, -4)), text)
  }
  assert.doesNotMatch(html, /contactless|network-circle|<canvas/)
  assert.ok(!html.includes(content.profile.name))
})
