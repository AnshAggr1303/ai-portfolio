"use client"

import type { KeyboardEvent } from "react"
import { BarChart3, Calendar, Code, Map, Mic, Package, Receipt, Waves, type LucideIcon } from "lucide-react"
import { useCanUseGlass } from "@/components/ui/GlassSurface"
import { useGlassLibrary } from "@/components/ui/glassLibrary"
import type { Project } from "@/lib/contentTypes"

// docs/design-spec.md, "Project cards". Every optical prop not listed here stays at the library default.
export const CARD_PROPS = {
  radius: 24,
  tilt3d: true,
  maxTilt: 12,
  auroraFlow: 0,
  fluidAuraWidth: 0,
  fluidBrightness: 0,
} as const

// The library sizes its card as a landscape credit card, so width, height and ratio are all replaced
const CARD_SIZE = { width: 224, height: 320, aspectRatio: "auto" } as const

// The names usable as `icon:` in content/projects/*.md
const ICONS: Record<string, LucideIcon> = {
  mic: Mic,
  waves: Waves,
  receipt: Receipt,
  package: Package,
  map: Map,
  calendar: Calendar,
  chart: BarChart3,
  code: Code,
}

// The art is a line logo low on a black card. Masking it by its own brightness leaves only the logo.
// (A blend mode can't do this: the glass card isolates its content from the canvas behind it.)
// The mask is cropped like the image, to the bottom square where the logo is drawn.
function Logo({ src }: { src: string }) {
  const mask = `url(${JSON.stringify(src)})`
  return (
    <img
      data-testid="project-art"
      src={src}
      alt=""
      draggable={false}
      // Out of the layout, so that a long stack keeps all of its room
      className="pointer-events-none absolute -left-3.5 -top-3.5 h-20 w-20 max-w-none object-cover object-bottom"
      style={{
        maskImage: mask,
        maskMode: "luminance",
        maskSize: "cover",
        maskPosition: "bottom",
      }}
    />
  )
}

// The "!" utilities beat the library's own stylesheet, which is injected after ours
function Face({ project }: { project: Project }) {
  const Icon = ICONS[project.icon] ?? Code
  return (
    <>
      <div className="credit-card-top gap-3">
        {/* The project's own logo takes the icon's place */}
        {project.art ? (
          <span className="relative h-[26px] w-[26px] shrink-0">
            <Logo src={project.art.dark} />
          </span>
        ) : (
          <Icon aria-hidden="true" className="h-[26px] w-[26px] shrink-0 text-[color:var(--card-text)] opacity-90" />
        )}
        <span className="credit-card-bank-name text-right uppercase !text-[10px] !tracking-[.16em]">
          {project.label}
        </span>
      </div>
      <div className="flex min-h-0 flex-col pt-3">
        <div className="mb-2.5 text-[22px] font-semibold leading-[1.15] tracking-tight text-[color:var(--card-text)]">
          {project.title}
        </div>
        {/* A very long stack is cut off here so that it cannot push the title or year off the card */}
        <div className="credit-card-number min-h-0 overflow-hidden !my-0 !select-none !flex-col !items-start !justify-start gap-[3px] !font-mono !text-[10px] !font-medium leading-[1.3] !tracking-[.18em] !text-[color:var(--card-icon-muted)]">
          {project.stack.map((item) => (
            <span key={item} className="max-w-full shrink-0 truncate">
              {item}
            </span>
          ))}
        </div>
        <div className="mt-3.5 font-mono text-[10px] font-medium leading-none tracking-[.18em] text-[color:var(--card-icon-muted)]">
          {project.year}
        </div>
      </div>
    </>
  )
}

type ProjectCardProps = { project: Project; onOpen: () => void; glass?: boolean }

export function ProjectCard({ project, onOpen, glass: wanted = true }: ProjectCardProps) {
  const supported = useCanUseGlass()
  const library = useGlassLibrary(wanted && supported)

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== "Enter" && event.key !== " ") return
    event.preventDefault()
    onOpen()
  }

  return (
    // The wrapper is the control: a focus ring may not be drawn on the glass hull itself
    <div
      role="button"
      tabIndex={0}
      aria-label={`Open ${project.title}`}
      onClick={onOpen}
      onKeyDown={onKeyDown}
      className="shrink-0 cursor-pointer rounded-[24px] text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-primary"
    >
      {library ? (
        <library.TactileCreditCard {...CARD_PROPS} style={{ ...CARD_SIZE, cursor: "pointer" }}>
          <Face project={project} />
        </library.TactileCreditCard>
      ) : (
        <div data-glass="fallback" className="h-80 w-56 rounded-[24px] bg-[rgba(16,16,20,.9)] p-6 light:text-white light:[--card-icon-muted:#b4b4bd] light:[--card-text:#fff]">
          <div className="flex h-full flex-col justify-between">
            <Face project={project} />
          </div>
        </div>
      )}
    </div>
  )
}
