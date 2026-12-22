/* eslint-disable @typescript-eslint/no-unused-vars */
"use client"

import Image from "next/image"
import { ChevronRight, Link } from "lucide-react"
import { Separator } from "@/components/ui/separator"
import { content } from "../../../generated/content"

// Built from content/projects/*.md
const PROJECT_CONTENT: ProjectProps[] = content.projects.map((project) => ({
  title: project.title,
  description: project.description,
  techStack: project.stack,
  date: project.year,
  links: [
    ...(project.repo ? [{ name: "GitHub", url: project.repo }] : []),
    ...(project.live ? [{ name: "Live", url: project.live }] : []),
  ],
  images: project.media.images,
}))

interface ProjectProps {
  title: string
  description?: string
  techStack?: string[]
  date?: string
  links?: { name: string; url: string }[]
  images?: { src: string; alt: string; aspectRatio?: "video" | "square" | "portrait" | "auto" | "wide" }[]
  isMobile?: boolean
}

const ProjectContent = ({ project }: { project: ProjectProps }) => {
  const projectData = PROJECT_CONTENT.find((p) => p.title === project.title)

  if (!projectData) return <div>Project details not available</div>

  return (
    <div className="space-y-10">
      <div className="rounded-3xl bg-[#F5F5F7] p-8 dark:bg-[#1D1D1F]">
        <div className="space-y-6">
          <div className="flex items-center gap-2 text-sm text-black dark:text-white">
            <span>{projectData.date}</span>
          </div>

          <p className="text-neutral-800 dark:text-white font-sans text-base leading-relaxed md:text-lg">
            {projectData.description}
          </p>

          <div className="pt-4">
            <h3 className="mb-3 text-sm tracking-wide text-black uppercase dark:text-white font-semibold">
              Technologies
            </h3>
            <div className="flex flex-wrap gap-2">
              {projectData.techStack?.map((tech, index) => (
                <span
                  key={index}
                  className="rounded-full bg-neutral-200 px-3 py-1 text-sm text-neutral-800 dark:bg-neutral-800 dark:text-neutral-200"
                >
                  {tech}
                </span>
              ))}
            </div>
          </div>
        </div>
      </div>

      {projectData.links && projectData.links.length > 0 && (
        <div className="mb-24">
          <div className="px-6 mb-4 flex items-center gap-2">
            <h3 className="text-sm tracking-wide text-black uppercase dark:text-white font-semibold">Links</h3>
            <Link className="text-muted-foreground w-4" />
          </div>
          <Separator className="my-4" />
          <div className="space-y-3">
            {projectData.links.map((link, index) => (
              <a
                key={index}
                href={link.url}
                target="_blank"
                rel="noopener noreferrer"
                className="group bg-[#F5F5F7] flex items-center justify-between rounded-xl p-4 transition-colors hover:bg-[#E5E5E7] dark:bg-neutral-800 dark:hover:bg-neutral-700"
              >
                <span className="font-light capitalize text-neutral-800 dark:text-white">{link.name}</span>
                <ChevronRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
              </a>
            ))}
          </div>
        </div>
      )}

      {projectData.images && projectData.images.length > 0 && (
        <div className="space-y-6">
          <div
            className={`grid gap-8 ${
              projectData.isMobile 
                ? "grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 justify-items-center max-w-7xl mx-auto" 
                : "grid-cols-1"
            }`}
          >
            {projectData.images.map((image, index) => {
              // Determine aspect ratio for each image
              const getAspectRatio = () => {
                if (projectData.isMobile) return "aspect-[9/16]"
                if (image.aspectRatio === "square") return "aspect-square"
                if (image.aspectRatio === "portrait") return "aspect-[3/4]"
                if (image.aspectRatio === "wide") return "aspect-[21/9]"
                if (image.aspectRatio === "auto") return "h-auto"
                return "aspect-video" // default landscape
              }

              const getObjectFit = () => {
                if (image.aspectRatio === "auto") return "object-contain"
                return "object-cover"
              }

              return (
                <div
                  key={index}
                  className={`relative overflow-hidden ${
                    projectData.isMobile
                      ? "aspect-[9/16] rounded-2xl w-full max-w-sm shadow-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800" 
                      : `${getAspectRatio()} rounded-2xl ${image.aspectRatio === "auto" ? "min-h-[400px]" : ""}`
                  }`}
                >
                  <Image
                    src={image.src || "/placeholder.svg"}
                    alt={image.alt}
                    fill={image.aspectRatio !== "auto"}
                    width={image.aspectRatio === "auto" ? 800 : undefined}
                    height={image.aspectRatio === "auto" ? 600 : undefined}
                    className={`${getObjectFit()} transition-transform hover:scale-105 ${
                      image.aspectRatio === "auto" ? "w-full h-auto" : ""
                    }`}
                    sizes={projectData.isMobile ? "(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw" : "(max-width: 1024px) 100vw, 912px"}
                  />
                </div>
              )
            })}
          </div>
        </div>
      )}
    </div>
  )
}

export const data = content.projects.map((project) => ({
  category: project.label,
  title: project.title,
  src: project.media.poster,
  content: <ProjectContent project={{ title: project.title }} />,
}))