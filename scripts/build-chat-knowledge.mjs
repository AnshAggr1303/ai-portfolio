// Turns loaded content/ into what the chat knows: its system prompt and the documents it retrieves from
import { createHash } from "node:crypto"
import { readFileSync } from "node:fs"

const bullets = (items) => items.map((item) => `- ${item}`).join("\n")
// Drops the lines of optional fields that were left out
const lines = (...parts) => parts.filter(Boolean).join("\n")

// Lets knowledge files use the persona's name without repeating it
function fill(text, profile) {
  return text.replaceAll("{{name}}", profile.name).replaceAll("{{firstName}}", profile.firstName)
}

function aboutProfile(p) {
  return lines(
    `## About ${p.name}`,
    `- Role: ${p.role} (${p.tagline})`,
    p.age && `- Age: ${p.age}`,
    `- Location: ${p.location}`,
    `- Email: ${p.email}`,
    ...Object.entries(p.links).map(([label, url]) => `- ${label}: ${url}`),
    "",
    p.bio,
    "",
    `### ${p.availability.headline}`,
    bullets([...p.availability.timing, ...p.availability.location]),
  )
}

function aboutProject(project) {
  return lines(
    `## Project: ${project.title}`,
    `- Category: ${project.label}`,
    `- Year: ${project.year}`,
    `- Tech: ${project.stack.join(", ")}`,
    project.repo && `- Code: ${project.repo}`,
    project.live && `- Live: ${project.live}`,
    "",
    project.description,
    project.notes && bullets(project.notes),
    project.credits && `Credits: ${project.credits}`,
  )
}

function fromContent({ profile, projects, experience, skills, fun }) {
  return [
    { title: `About ${profile.name}`, type: "profile", content: aboutProfile(profile) },
    // One list of everything, so "what have you built?" isn't limited to the closest few projects
    {
      title: "All Projects",
      type: "projects",
      content: lines("## Projects", bullets(projects.map((p) => `${p.title} (${p.label}, ${p.year})`))),
    },
    ...projects.map((p) => ({ title: `Project: ${p.title}`, type: "projects", content: aboutProject(p) })),
    {
      title: "Work Experience",
      type: "experience",
      content: lines(
        "## Work Experience",
        bullets(experience.map((r) => `${r.title} at ${r.company} (${r.period}, ${r.location}): ${r.summary}`)),
      ),
    },
    {
      title: "Skills",
      type: "skills",
      content: lines(
        "## Skills",
        bullets(skills.map((g) => `${g.title}: ${g.items.map((item) => item.name).join(", ")}`)),
      ),
    },
    {
      title: fun.title,
      type: "fun",
      content: lines(`## ${fun.title}`, bullets(fun.photos.map((photo) => photo.caption ?? photo.alt))),
    },
  ]
}

// Vectors saved by scripts/precompute-embeddings.ts. They only save API calls, so a missing
// or broken file means "embed everything when first asked", never a failed build.
export function readEmbeddings(path) {
  try {
    return new Map(JSON.parse(readFileSync(path, "utf8")).map((e) => [e.contentHash, e.embedding]))
  } catch (error) {
    if (error.code !== "ENOENT") console.warn(`Ignoring unreadable ${path}`)
    return new Map()
  }
}

export function buildChatKnowledge({ content, knowledge }, embeddings = new Map()) {
  const { profile } = content
  const files = knowledge.map((k) => ({ ...k, title: fill(k.title, profile), content: fill(k.content, profile) }))

  // Files of type "system" are instructions, sent with every question rather than retrieved
  const systemPrompt = [
    `You are ${profile.name}, ${profile.role}. Speak in the first person as ${profile.firstName}.`,
    ...files.filter((k) => k.type === "system").map((k) => k.content.trim()),
  ].join("\n\n")

  const documents = [
    ...fromContent(content),
    ...files.filter((k) => k.type !== "system" && k.embed).map(({ title, type, content }) => ({ title, type, content })),
  ]

  // Matched on a hash of the text, so an edited document can never keep its old vector
  const chunks = documents.map((document) => {
    const embedding = embeddings.get(createHash("sha256").update(document.content, "utf8").digest("hex"))
    return embedding ? { ...document, embedding } : document
  })

  return { systemPrompt, chunks }
}
