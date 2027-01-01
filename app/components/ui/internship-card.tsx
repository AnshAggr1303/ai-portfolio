"use client"

import { motion } from "framer-motion"
import { CalendarDays, Code2, Globe } from "lucide-react"
import { Fragment } from "react"
import { content } from "../../../generated/content"
import { TiltGlassCard } from "./TiltGlassCard"

// Each entry on its own line, as written in content/profile.md
const lines = (items: string[]) =>
  items.map((item, index) => (
    <Fragment key={item}>
      {item}
      {index < items.length - 1 && (
        <>
          {" "}
          <br />
        </>
      )}
    </Fragment>
  ))

const InternshipCard = () => {
  const { name, email, availability } = content.profile
  const initials = name.split(/\s+/).map((part) => part[0]).join("").slice(0, 2).toUpperCase()

  const openMail = () => {
    window.open(`mailto:${email}`, "_blank")
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 40 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.5 }}
      className="mx-auto mt-8 w-full max-w-4xl"
    >
      <TiltGlassCard maxTilt={6} data-testid="internship-card" className="px-6 py-8 font-sans sm:px-10 md:px-16 md:py-12">
        {/* Header */}
        <div className="mb-6 flex flex-col items-center sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-4">
            {/* Avatar placeholder */}
            <div className="bg-muted h-16 w-16 overflow-hidden rounded-full shadow-md border-2 border-gray-200">
              <div className="h-full w-full bg-black flex items-center justify-center text-white text-xl font-bold">
                {initials}
              </div>
            </div>
            <div>
              <h2 className="text-foreground text-2xl font-semibold">{name}</h2>
              <p className="text-muted-foreground text-sm">{availability.headline}</p>
            </div>
          </div>

          {/* Live badge */}
          <div className="mt-4 flex items-center gap-2 sm:mt-0">
            <span className="flex items-center gap-1 rounded-full border border-green-500 px-3 py-0.5 text-sm font-medium text-green-500 light:border-green-700 light:text-green-700">
              <span className="relative flex h-2 w-2">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-green-500 opacity-75"></span>
                <span className="relative inline-flex h-2 w-2 rounded-full bg-green-500"></span>
              </span>
              Available
            </span>
          </div>
        </div>

        {/* Internship Info */}
        <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
          <div className="flex items-start gap-3">
            <CalendarDays className="mt-1 h-5 w-5 text-link" />
            <div>
              <p className="text-foreground text-sm font-medium">Availability</p>
              <p className="text-muted-foreground text-sm">
                {lines(availability.timing)} <br />
              </p>
            </div>
          </div>
          <div className="flex items-start gap-3">
            <Globe className="mt-1 h-5 w-5 text-green-500" />
            <div>
              <p className="text-foreground text-sm font-medium">Location</p>
              <p className="text-muted-foreground text-sm">
                {lines(availability.location)}
              </p>
            </div>
          </div>

          {/* Tech Stack */}
          <div className="flex items-start gap-3 sm:col-span-2">
            <Code2 className="mt-1 h-5 w-5 text-purple-500" />
            <div className="w-full">
              <p className="text-foreground text-sm font-medium">Tech Stack</p>
              <div className="text-muted-foreground grid grid-cols-1 gap-y-1 text-sm sm:grid-cols-2">
                <ul className="list-disc pl-4">
                  {availability.stackLeft.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
                <ul className="list-disc pl-4">
                  {availability.stackRight.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                  <li>
                    <a
                      href={`/chat?query=${encodeURIComponent(availability.skillsQuestion)}`}
                      className="cursor-pointer text-link underline hover:text-link/80 transition-colors"
                    >
                      See more
                    </a>
                  </li>
                </ul>
              </div>
            </div>
          </div>
        </div>

        {/* What I bring */}
        <div className="mt-10">
          <p className="text-foreground mb-2 text-lg font-semibold">What I bring</p>
          <p className="text-foreground text-sm">
            {lines(availability.whatIBring)}
          </p>
        </div>

        {/* Goal */}
        <div className="mt-8">
          <p className="text-foreground mb-2 text-lg font-semibold">Goal</p>
          <p className="text-foreground text-sm">
            {lines(availability.goal)}
          </p>
        </div>

        {/* Contact button */}
        <div className="mt-10 flex justify-center">
          <button
            onClick={openMail}
            className="cursor-pointer rounded-full bg-black px-8 py-3 font-semibold text-white transition-all duration-300 hover:bg-zinc-800 hover:scale-105 shadow-lg hover:shadow-xl"
          >
            Contact me
          </button>
        </div>
      </TiltGlassCard>
    </motion.div>
  )
}

export default InternshipCard