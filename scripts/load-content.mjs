// Reads a content/ folder and checks every file against its schema
import { readFileSync, readdirSync } from "node:fs"
import { join } from "node:path"
import { parse } from "yaml"
import * as schema from "./content-schema.mjs"

// Returns the data as written, not zod's copy, which would reorder keys
function check(path, shape, data) {
  const result = shape.safeParse(data)
  if (result.success) return data

  const problems = result.error.issues.flatMap((issue) => {
    if (issue.code === "unrecognized_keys") {
      return issue.keys.map((key) => `${[...issue.path, key].join(".")}: unknown field`)
    }
    return [`${issue.path.join(".") || "(whole file)"}: ${issue.message}`]
  })
  throw new Error(problems.map((problem) => `content/${path}: ${problem}`).join("\n"))
}

export function loadContent(dir) {
  const read = (path) => readFileSync(join(dir, path), "utf8").replace(/\r\n/g, "\n")

  function yaml(path, source) {
    try {
      return parse(source)
    } catch (error) {
      throw new Error(`content/${path}: ${error.message}`)
    }
  }

  // The body is returned untouched: knowledge text is hashed, so every byte counts
  function markdown(path, shape) {
    const match = /^---\n([\s\S]*?)\n---\n([\s\S]*)$/.exec(read(path))
    if (!match) throw new Error(`content/${path} needs front matter between two --- lines`)
    return { data: check(path, shape, yaml(path, match[1]) ?? {}), body: match[2] }
  }

  const yamlFile = (path, shape) => check(path, shape, yaml(path, read(path)))

  const markdownFiles = (folder) =>
    readdirSync(join(dir, folder))
      .filter((name) => name.endsWith(".md"))
      .sort()
      .map((name) => `${folder}/${name}`)

  const profileFile = markdown("profile.md", schema.profile)

  const content = {
    profile: { ...profileFile.data, bio: profileFile.body.trim() },
    projects: markdownFiles("projects").map((path) => {
      const { data, body } = markdown(path, schema.project)
      return { ...data, year: String(data.year), description: body.trim() }
    }),
    experience: markdown("experience.md", schema.experience).data.roles,
    skills: yamlFile("skills.yml", schema.skills).groups,
    fun: markdown("fun.md", schema.fun).data,
    quickQuestions: yamlFile("quick-questions.yml", schema.quickQuestions).groups,
    chat: yamlFile("chat.yml", schema.chat),
  }

  const knowledge = markdownFiles("knowledge").map((path) => {
    const { data, body } = markdown(path, schema.knowledge)
    return { title: data.title, type: data.type, embed: data.embed !== false, content: body }
  })

  return { content, knowledge }
}
