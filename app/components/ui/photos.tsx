"use client"

import { useState } from "react"
import { motion, AnimatePresence } from "framer-motion"
import Image from "next/image"
import { X } from "lucide-react"
import { TiltGlassCard } from "./TiltGlassCard"

export interface PhotoItem {
  src: string
  alt: string
  caption?: string
}

interface PhotosProps {
  photos: PhotoItem[]
  className?: string
  title?: string
}

export function Photos({ photos, className = "", title }: PhotosProps) {
  const [selectedPhoto, setSelectedPhoto] = useState<PhotoItem | null>(null)

  // Function to open the photo in full size
  const openPhoto = (photo: PhotoItem) => {
    setSelectedPhoto(photo)
  }

  // Function to close the full-size photo
  const closePhoto = () => {
    setSelectedPhoto(null)
  }

  // Determine grid layout based on number of photos
  const getGridClasses = () => {
    switch (photos.length) {
      case 1:
        return "grid-cols-1"
      case 2:
        return "grid-cols-1 sm:grid-cols-2"
      case 3:
        return "grid-cols-1 sm:grid-cols-2 md:grid-cols-3"
      default:
        return "grid-cols-1 sm:grid-cols-2 md:grid-cols-3"
    }
  }

  return (
    <div className={`mx-auto w-full ${className}`}>
      {/* One frame around all the photos keeps the page's glass count low however many there are */}
      <TiltGlassCard
        maxTilt={12}
        data-testid="adventure-card"
        className="w-full p-2 font-sans"
        flat="w-full rounded-3xl px-6 py-8 font-sans"
      >
        {/* Title Section (if provided) */}
        {title && (
          <div className="p-4">
            <h2 className="text-foreground text-3xl font-semibold md:text-4xl">{title}</h2>
          </div>
        )}

        {/* Photos Grid */}
        <div className={`grid ${getGridClasses()} gap-2 light:gap-6`}>
          {photos.map((photo, index) => (
            <button
              type="button"
              key={index}
              className="group relative aspect-square cursor-pointer overflow-hidden rounded-2xl"
              onClick={() => openPhoto(photo)}
            >
              <Image
                src={photo.src || "/placeholder.svg"}
                alt={photo.alt}
                fill
                // A lone photo spans the whole chat column, so it needs a wider file
                sizes={
                  photos.length === 1
                    ? "(max-width: 768px) 100vw, 736px"
                    : "(max-width: 640px) 100vw, (max-width: 768px) 50vw, 344px"
                }
                priority={index === 0}
                // The image grows, not the button, so the panel's padding stays put
                className="object-cover light:transition-transform light:group-hover:scale-[1.02] motion-reduce:!transform-none"
              />

              {/* Frosted caption bar, plain CSS: the WebGL glass cannot blur a photo behind it.
                  The classic theme shows the caption over the whole photo, on hover and focus only */}
              {photo.caption && (
                <span className="absolute inset-x-0 bottom-0 flex h-14 items-center bg-black/35 px-4 text-left backdrop-blur-md light:top-0 light:h-auto light:items-end light:bg-black/30 light:p-4 light:opacity-0 light:backdrop-blur-none light:transition-opacity light:group-hover:opacity-100 light:group-focus-visible:opacity-100">
                  <span className="line-clamp-2 text-sm font-medium text-white">{photo.caption}</span>
                </span>
              )}
            </button>
          ))}
        </div>
      </TiltGlassCard>

      {/* Fullscreen Photo Modal */}
      <AnimatePresence>
        {selectedPhoto && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 p-4"
            onClick={closePhoto}
          >
            <motion.div
              initial={{ scale: 0.9 }}
              animate={{ scale: 1 }}
              exit={{ scale: 0.9 }}
              className="relative max-h-[90vh] max-w-[90vw] rounded-lg overflow-hidden"
              onClick={(e) => e.stopPropagation()}
            >
              {/* Close button */}
              <button
                type="button"
                aria-label="Close photo"
                className="absolute top-4 right-4 z-10 rounded-full bg-black/50 p-2 text-white hover:bg-black/70"
                onClick={closePhoto}
              >
                <X className="h-6 w-6" />
              </button>

              <div className="relative aspect-auto h-auto max-h-[80vh] w-auto">
                <Image
                  src={selectedPhoto.src || "/placeholder.svg"}
                  alt={selectedPhoto.alt}
                  width={1200}
                  height={900}
                  className="h-auto max-h-[80vh] w-auto max-w-[90vw] object-contain"
                />
              </div>

              {/* Caption */}
              {selectedPhoto.caption && (
                <div className="bg-black/60 p-4">
                  <p className="text-center text-white">{selectedPhoto.caption}</p>
                </div>
              )}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

export default Photos
