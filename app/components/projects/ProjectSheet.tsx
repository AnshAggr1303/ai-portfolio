"use client"

import { useLayoutEffect, useRef } from "react"
import Image from "next/image"
import { ChevronRight, X } from "lucide-react"
import type { Project, ProjectImage } from "@/lib/contentTypes"

const ASPECT: Record<NonNullable<ProjectImage["aspectRatio"]>, string> = {
  video: "aspect-video",
  square: "aspect-square",
  portrait: "aspect-[3/4]",
  wide: "aspect-[21/9]",
  auto: "",
}

const HEADING = "mb-3 text-sm font-semibold uppercase tracking-wide text-muted-foreground"

export function ProjectSheet({ project, onClose }: { project: Project; onClose: () => void }) {
  const dialogRef = useRef<HTMLDialogElement>(null)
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
      className="m-0 h-full max-h-none w-full max-w-none overflow-y-auto overscroll-contain bg-transparent p-4 text-foreground backdrop:bg-black/80 backdrop:backdrop-blur-sm sm:p-10"
    >
      <div className="mx-auto max-w-3xl rounded-[24px] bg-[#1b1e21] shadow-surface light:bg-white">
        <div className="sticky top-0 z-10 flex justify-end p-4">
          <button
            type="button"
            aria-label="Close"
            onClick={onClose}
            className="flex h-10 w-10 items-center justify-center rounded-full bg-[rgba(16,16,20,.9)] text-white transition-colors hover:bg-black"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-8 px-6 pb-10 sm:px-10">
          <div>
            <p className="text-base font-medium text-muted-foreground">{project.label}</p>
            <h2 className="mt-2 text-3xl font-semibold md:text-5xl">{project.title}</h2>
            <p className="mt-4 font-mono text-sm text-muted-foreground">{project.year}</p>
            <p className="mt-4 text-base leading-relaxed md:text-lg">{project.description}</p>
          </div>

          <div>
            <h3 className={HEADING}>Technologies</h3>
            <div className="flex flex-wrap gap-2">
              {project.stack.map((item) => (
                <span key={item} className="rounded-full bg-secondary px-3 py-1 text-sm">
                  {item}
                </span>
              ))}
            </div>
          </div>

          {links.length > 0 && (
            <div>
              <h3 className={HEADING}>Links</h3>
              <div className="space-y-3">
                {links.map((link) => (
                  <a
                    key={link.name}
                    href={link.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="group flex items-center justify-between rounded-xl bg-secondary p-4"
                  >
                    {link.name}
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
                  sizes="(max-width: 1024px) 100vw, 768px"
                  className={auto ? "h-auto w-full" : "object-cover"}
                />
              </div>
            )
          })}
        </div>
      </div>
    </dialog>
  )
}
