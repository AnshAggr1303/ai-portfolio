"use client"

import Image from "next/image"
import type React from "react"
import { useState } from "react"
import { content } from "../../../generated/content"

export interface ProfileCardProps {
  name: string
  age?: number
  location: string
  title: string
  bio: string
  tags: string[]
  profileImage: string
}

// No animation or hover effect of its own: the message around it already fades in
const ProfileCard: React.FC<ProfileCardProps> = ({ name, age, location, title, bio, tags, profileImage }) => {
  const [imageError, setImageError] = useState(false)

  return (
    <div data-testid="profile-card" className="mx-auto w-full max-w-5xl py-4">
      <div className="grid grid-cols-1 items-center gap-6 md:grid-cols-[360px_minmax(0,1fr)]">
        {/* Image section */}
        <div className="relative mx-auto aspect-square w-full max-w-[360px] overflow-hidden rounded-2xl bg-card">
          <Image
            src={imageError || !profileImage ? "/placeholder.svg" : profileImage}
            alt={name}
            fill
            sizes="(max-width: 767px) 100vw, 360px"
            priority
            className="object-cover object-center"
            onError={() => setImageError(true)}
          />
        </div>

        {/* Text content section */}
        <div className="flex flex-col space-y-2">
          <div>
            <h1 className="text-foreground text-2xl font-bold md:text-3xl tracking-tight leading-tight">
              {name}
            </h1>
            <div className="mt-1 flex flex-col gap-1 md:flex-row md:items-center md:gap-4">
              {age !== undefined && (
                <>
                  <p className="text-muted-foreground font-medium text-sm">{age} years old</p>
                  <div className="bg-subtle hidden h-1.5 w-1.5 rounded-full md:block" />
                </>
              )}
              <p className="text-muted-foreground font-medium text-sm">{location}</p>
            </div>
            <p className="text-foreground mt-1 text-base font-semibold">{title}</p>
          </div>

          <div className="text-foreground mt-3 leading-relaxed font-medium text-sm">
            {bio.split("\n\n").map((paragraph, index) => (
              <p key={index} className={index > 0 ? "mt-2" : ""}>
                {paragraph}
              </p>
            ))}
          </div>

          {/* Tags/Keywords */}
          <div className="mt-3 flex flex-wrap gap-1.5">
            {tags.map((tag) => (
              <span key={tag} className="bg-muted text-foreground rounded-full px-2.5 py-1 text-xs font-medium">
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
  bio: profile.bio,
  tags: profile.tags,
  profileImage: profile.photo,
}

export default ProfileCard
