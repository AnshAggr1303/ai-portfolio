"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import { ArrowLeft, ArrowRight } from "lucide-react"
import { useIsClassic } from "@/components/ThemeProvider"
import { ClassicProjectCard } from "@/components/projects/ClassicProjectCard"
import { ProjectCard } from "@/components/projects/ProjectCard"
import { ProjectSheet } from "@/components/projects/ProjectSheet"
import { GlassSurface } from "@/components/ui/GlassSurface"
import type { Project } from "@/lib/contentTypes"
import { cn } from "@/lib/utils"
import { content } from "../../../generated/content"

export const FILTERS = [
  { value: "all", label: "All" },
  { value: "ai", label: "AI" },
  { value: "data", label: "Data" },
  { value: "saas", label: "SaaS" },
] as const

type Filter = (typeof FILTERS)[number]["value"]

export const filterProjects = (projects: Project[], filter: Filter) =>
  filter === "all" ? projects : projects.filter((project) => project.category === filter)

// One card and the gap after it: glass 224 + 18px, classic 265 + 28px
const SCROLL_STEP = { glass: 242, classic: 293 }

const ARROWS = [
  { label: "Scroll left", direction: -1, Icon: ArrowLeft },
  { label: "Scroll right", direction: 1, Icon: ArrowRight },
]

// glass is off for replies further up the chat, which then use the CSS cards
export default function AllProjects({ glass = true }: { glass?: boolean }) {
  const [filter, setFilter] = useState<Filter>("all")
  const [open, setOpen] = useState<Project | null>(null)
  const [canScroll, setCanScroll] = useState([false, false])
  const rowRef = useRef<HTMLDivElement>(null)
  const classic = useIsClassic()
  // The classic carousel has no filter chips, so a filter chosen in dark must not hide anything
  const projects = classic ? content.projects : filterProjects(content.projects, filter)
  const step = classic ? SCROLL_STEP.classic : SCROLL_STEP.glass

  const checkScroll = useCallback(() => {
    const row = rowRef.current
    if (!row) return
    // A pixel of slack: zoomed browsers report fractional scroll positions
    setCanScroll([row.scrollLeft > 1, row.scrollLeft < row.scrollWidth - row.clientWidth - 1])
  }, [])

  // The observer reports once straight away, and again whenever the row changes width
  useEffect(() => {
    const row = rowRef.current
    if (!row) return
    row.scrollLeft = 0
    const observer = new ResizeObserver(checkScroll)
    observer.observe(row)
    return () => observer.disconnect()
  }, [filter, classic, checkScroll])

  return (
    <div data-testid="projects-reply" className="w-full pt-8">
      <h2 className="project-heading text-xl font-bold md:text-3xl">My Projects</h2>

      {!classic && (
        <GlassSurface glass={glass} radius={24} role="group" aria-label="Filter projects" className="mt-4 inline-flex gap-1 p-1">
          {FILTERS.map(({ value, label }) => (
            <button
              key={value}
              type="button"
              aria-pressed={filter === value}
              onClick={() => setFilter(value)}
              className={cn(
                "h-9 rounded-full px-4 text-sm font-medium transition-colors",
                filter === value ? "bg-secondary text-foreground" : "text-muted-foreground hover:text-foreground",
              )}
            >
              {label}
            </button>
          ))}
        </GlassSurface>
      )}

      {/* The padding leaves room for a tilted or grown card, which a scrolling row would otherwise clip */}
      {/* On phones a swipe comes to rest on a card rather than between two */}
      <div
        ref={rowRef}
        data-testid="project-row"
        onScroll={checkScroll}
        className={cn(
          "snap-x snap-mandatory overflow-x-auto py-5 [scrollbar-width:none] md:snap-none",
          classic ? "px-1" : "px-2",
        )}
      >
        <div className={cn("flex w-max", classic ? "gap-7" : "mx-auto gap-[18px]")}>
          {projects.map((project) => (
            // The wrapper is the snap target, so a tilting card does not move its own snap point
            <div key={project.slug} className="snap-center">
              {classic ? (
                <ClassicProjectCard project={project} onOpen={() => setOpen(project)} />
              ) : (
                <ProjectCard project={project} glass={glass} onOpen={() => setOpen(project)} />
              )}
            </div>
          ))}
        </div>
        {projects.length === 0 && <p className="text-sm text-muted-foreground">No projects here yet.</p>}
      </div>

      <div className={cn("flex justify-end gap-2", classic && "mr-4 md:mr-20")}>
        {ARROWS.map(({ label, direction, Icon }, index) => (
          <button
            key={label}
            type="button"
            aria-label={label}
            disabled={!canScroll[index]}
            onClick={() => rowRef.current?.scrollBy({ left: direction * step, behavior: "smooth" })}
            className={cn(
              "flex items-center justify-center rounded-full",
              classic
                ? "h-12 w-12 bg-gray-100 text-gray-500 disabled:opacity-50"
                : "h-10 w-10 bg-secondary disabled:opacity-40",
            )}
          >
            <Icon className={classic ? "h-6 w-6" : "h-5 w-5"} />
          </button>
        ))}
      </div>

      {open && <ProjectSheet project={open} onClose={() => setOpen(null)} />}
    </div>
  )
}
