"use client"

import { useLayoutEffect, useRef } from "react"
import Image from "next/image"
import { motion, MotionConfig } from "framer-motion"
import { ChevronRight, Link as LinkIcon, X } from "lucide-react"
import { useIsClassic } from "@/components/ThemeProvider"
import type { Project, ProjectImage } from "@/lib/contentTypes"
import { cn } from "@/lib/utils"

const ASPECT: Record<NonNullable<ProjectImage["aspectRatio"]>, string> = {
  video: "aspect-video",
  square: "aspect-square",
  portrait: "aspect-[3/4]",
  wide: "aspect-[21/9]",
  auto: "",
}

// The light theme keeps the original site's sheet, which is dark too. The theme's colour tokens
// are light there, so its colours are written out.
const LOOKS = {
  glass: {
    dialog: "text-foreground backdrop:bg-black/80",
    sheet: "max-w-3xl rounded-[24px] bg-[#1b1e21] shadow-surface",
    close: "bg-[rgba(16,16,20,.9)] text-white hover:bg-black",
    muted: "text-muted-foreground",
    heading: "text-muted-foreground",
    chip: "bg-secondary",
    link: "bg-secondary",
    sizes: "(max-width: 1024px) 100vw, 768px",
  },
  classic: {
    dialog: "text-white backdrop:bg-black/90",
    sheet: "max-w-5xl rounded-3xl bg-[#161616] shadow-2xl",
    close: "bg-neutral-200 text-neutral-900 hover:bg-white",
    muted: "text-white",
    heading: "text-white",
    chip: "bg-[#272727] text-neutral-200",
    link: "bg-[#262626] font-light hover:bg-[#333333]",
    sizes: "(max-width: 1024px) 100vw, 944px",
  },
}

export function ProjectSheet({ project, onClose }: { project: Project; onClose: () => void }) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const classic = useIsClassic()
  const look = classic ? LOOKS.classic : LOOKS.glass
  const heading = cn("text-sm font-semibold uppercase tracking-wide", look.heading)
  const links = [
    ...(project.repo ? [{ name: "GitHub", url: project.repo }] : []),
    ...(project.live ? [{ name: "Live", url: project.live }] : []),
  ]

  // showModal puts the sheet above every transformed ancestor, keeps focus inside and returns it after.
  // A layout effect, so that close() runs while the dialog is still in the page and can return focus.
  useLayoutEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    const overflow = document.body.style.overflow
    document.body.style.overflow = "hidden"
    dialog.showModal()
    return () => {
      dialog.close()
      document.body.style.overflow = overflow
    }
  }, [])

  // Year and description sit under the title in dark, and inside the grey panel in light
  const summary = (
    <>
      <p className={cn("mt-4 text-sm", look.muted, !classic && "font-mono")}>{project.year}</p>
      <p className="mt-4 text-base leading-relaxed md:text-lg">{project.description}</p>
    </>
  )
  const technologies = (
    <div>
      <h3 className={cn("mb-3", heading)}>Technologies</h3>
      <div className="flex flex-wrap gap-2">
        {project.stack.map((item) => (
          <span key={item} className={cn("rounded-full px-3 py-1 text-sm", look.chip)}>
            {item}
          </span>
        ))}
      </div>
    </div>
  )

  return (
    <dialog
      ref={dialogRef}
      aria-label={project.title}
      onCancel={(event) => {
        event.preventDefault()
        onClose()
      }}
      // The effect above closes and reopens once in development; only a dialog that stayed shut counts
      onClose={(event) => !event.currentTarget.open && onClose()}
      // The dialog fills the screen, so a click that lands on it and not on the panel is outside
      onClick={(event) => event.target === event.currentTarget && onClose()}
      className={cn(
        "m-0 h-full max-h-none w-full max-w-none overflow-y-auto overscroll-contain bg-transparent p-4 backdrop:backdrop-blur-sm sm:p-10",
        look.dialog,
      )}
    >
      <MotionConfig reducedMotion="user">
        <motion.div
          initial={classic ? { opacity: 0, scale: 0.95 } : false}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.2 }}
          className={cn("mx-auto", look.sheet)}
        >
          <div className="sticky top-0 z-10 flex justify-end p-4">
            <button
              type="button"
              aria-label="Close"
              onClick={onClose}
              className={cn("flex h-10 w-10 items-center justify-center rounded-full transition-colors", look.close)}
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          <div className="space-y-8 px-6 pb-10 sm:px-10">
            <div>
              <p className={cn("text-base font-medium", look.muted)}>{project.label}</p>
              <h2 className="mt-2 text-3xl font-semibold md:text-5xl">{project.title}</h2>
              {!classic && summary}
            </div>

            {classic ? (
              <div className="space-y-6 rounded-3xl bg-[#1d1d1f] p-6 sm:p-8 [&>p:first-child]:mt-0">
                {summary}
                {technologies}
              </div>
            ) : (
              technologies
            )}

            {links.length > 0 && (
              <div>
                <div className={cn(classic && "mb-4 border-b border-white/70 px-6 pb-4")}>
                  <h3 className={cn("flex items-center gap-2", !classic && "mb-3", heading)}>
                    Links
                    {classic && <LinkIcon aria-hidden="true" className="h-4 w-4 text-neutral-400" />}
                  </h3>
                </div>
                <div className="space-y-3">
                  {links.map((link) => (
                    <a
                      key={link.name}
                      href={link.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className={cn("group flex items-center justify-between rounded-xl p-4", look.link)}
                    >
                      <span>{link.name}</span>
                      <ChevronRight className="h-4 w-4 transition-transform group-hover:translate-x-1 motion-reduce:transform-none" />
                    </a>
                  ))}
                </div>
              </div>
            )}

            {project.media.images.map((image) => {
              const ratio = image.aspectRatio ?? "video"
              const auto = ratio === "auto"
              return (
                <div key={image.src} className={`relative overflow-hidden rounded-2xl ${ASPECT[ratio]}`}>
                  <Image
                    src={image.src}
                    alt={image.alt}
                    fill={!auto}
                    width={auto ? 800 : undefined}
                    height={auto ? 600 : undefined}
                    sizes={look.sizes}
                    // The sheet exists only once opened, so nothing is saved by waiting; lazy loading
                    // inside this scrolling, scaling dialog sometimes never started the request
                    loading="eager"
                    className={auto ? "h-auto w-full" : "object-cover"}
                  />
                </div>
              )
            })}
          </div>
        </motion.div>
      </MotionConfig>
    </dialog>
  )
}
