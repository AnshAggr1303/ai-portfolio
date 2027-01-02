"use client"
import { Download } from "lucide-react"
import Image from "next/image"
import { content } from "../../../generated/content"
import { TiltGlassCard } from "./TiltGlassCard"

export function Resume() {
  // Resume details
  const { name, resume } = content.profile
  const resumeDetails = {
    title: `${name}'s Resume`,
    description: resume.description,
    fileType: resume.fileType,
    lastUpdated: resume.lastUpdated,
    fileSize: resume.fileSize,
    previewImageSrc: resume.preview,
    downloadUrl: resume.file,
  }

  const handleDownload = () => {
    // Create a link element
    const link = document.createElement("a")
    link.href = resumeDetails.downloadUrl
    link.download = resumeDetails.downloadUrl.split("/").pop() || "resume.pdf"
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
  }

  return (
    <div className="mx-auto w-full py-8 font-sans">
      {/* p-2 leaves the 8px of glass showing around the preview; the classic panel has it flush */}
      <TiltGlassCard
        maxTilt={8}
        radius={16}
        data-testid="resume-card"
        onClick={handleDownload}
        className="group cursor-pointer p-2"
        flat="group cursor-pointer rounded-xl"
      >
        {/* Preview Image */}
        <div className="relative aspect-[3/4] w-full overflow-hidden rounded-lg light:rounded-none">
          <Image
            src={resumeDetails.previewImageSrc || "/placeholder.svg"}
            alt="Resume Preview"
            fill
            sizes="(max-width: 768px) 100vw, 736px"
            priority
            className="object-cover transition-transform duration-300 group-hover:scale-105"
          />
        </div>

        {/* Details area */}
        <div className="p-5">
          <div className="flex items-center justify-between">
            <div className="min-w-0 break-words">
              <h3 className="text-lg font-medium text-foreground">{resumeDetails.title}</h3>
              <p className="text-sm text-muted-foreground">{resumeDetails.description}</p>
              <div className="mt-1 flex text-xs text-muted-foreground">
                <span>{resumeDetails.fileType}</span>
                <span className="mx-2">•</span>
                <span>Updated {resumeDetails.lastUpdated}</span>
                <span className="mx-2">•</span>
                <span>{resumeDetails.fileSize}</span>
              </div>
            </div>
            {/* Download indicator */}
            {/* No handler of its own: the click reaches the card, and the keyboard can get here */}
            <button
              type="button"
              aria-label="Download resume"
              className="flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-full bg-black text-primary-foreground group-hover:bg-black/80"
            >
              <Download className="h-5 w-5" />
            </button>
          </div>
        </div>
      </TiltGlassCard>
    </div>
  )
}

export default Resume
