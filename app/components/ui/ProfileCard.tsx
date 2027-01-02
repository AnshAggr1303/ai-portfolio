"use client"

import Image from "next/image"
import type React from "react"
import { useState } from "react"
import { content } from "../../../generated/content"
import { useIsClassic } from "../ThemeProvider"

export interface ProfileCardProps {
  name: string
  age?: number
  location: string
  title: string
  // Shown by the classic theme only
  tagline: string
  bio: string
  tags: string[]
  profileImage: string
}

// No animation or hover effect of its own: the message around it already fades in
const ProfileCard: React.FC<ProfileCardProps> = ({ name, age, location, title, tagline, bio, tags, profileImage }) => {
  const classic = useIsClassic()
  const [imageError, setImageError] = useState(false)

  return (
    <div data-testid="profile-card" className="mx-auto w-full max-w-5xl py-4">
      <div className="grid grid-cols-1 items-center gap-6 md:grid-cols-[360px_minmax(0,1fr)] light:md:grid-cols-[420px_minmax(0,1fr)]">
        {/* Image section */}
        <div className="relative mx-auto aspect-square w-full max-w-[360px] overflow-hidden rounded-2xl bg-card light:max-w-[420px] light:bg-white light:shadow-lg">
          <Image
            src={imageError || !profileImage ? "/placeholder.svg" : profileImage}
            alt={name}
            fill
            sizes={`(max-width: 767px) 100vw, ${classic ? 420 : 360}px`}
            priority
            className="object-cover object-center"
            onError={() => setImageError(true)}
          />
        </div>

        {/* Text content section */}
        <div className="flex min-w-0 flex-col space-y-2 break-words">
          <div>
            <h1 className="text-foreground text-2xl font-bold md:text-3xl tracking-tight leading-tight light:text-3xl light:md:text-4xl light:leading-tight light:md:leading-tight light:bg-gradient-to-r light:from-gray-900 light:to-gray-600 light:bg-clip-text light:text-transparent">
              {name}
            </h1>
            <div className="mt-1 flex flex-col gap-1 md:flex-row md:items-center md:gap-4">
              {age !== undefined && (
                <>
                  <p className="text-muted-foreground font-medium text-sm">{age} years old</p>
                  <div className="bg-subtle hidden h-1.5 w-1.5 shrink-0 rounded-full md:block light:bg-gray-300" />
                </>
              )}
              <p className="text-muted-foreground font-medium text-sm">{location}</p>
            </div>
            <p className="text-foreground mt-1 text-base font-semibold light:text-gray-800">{title}</p>
            {classic && <p className="mt-0.5 text-sm font-medium text-gray-500">{tagline}</p>}
          </div>

          <div className="text-foreground mt-3 leading-relaxed font-medium text-sm light:text-gray-800">
            {bio.split("\n\n").map((paragraph, index) => (
              <p key={index} className={index > 0 ? "mt-2" : ""}>
                {paragraph}
              </p>
            ))}
          </div>

          {/* Tags/Keywords */}
          <div className="mt-3 flex flex-wrap gap-1.5">
            {tags.map((tag) => (
              <span key={tag} className="bg-muted text-foreground rounded-full px-2.5 py-1 text-xs font-medium light:bg-gray-100 light:text-gray-700">
                {tag}
              </span>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}

const { profile } = content

export const profileData: ProfileCardProps = {
  name: profile.name,
  age: profile.age,
  location: profile.location,
  title: profile.role,
  tagline: profile.tagline,
  bio: profile.bio,
  tags: profile.tags,
  profileImage: profile.photo,
}

export default ProfileCard
