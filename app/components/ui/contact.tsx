"use client"
import { Github, Linkedin, Instagram, Link2, type LucideIcon } from "lucide-react"
import { content } from "../../../generated/content"
import { TiltGlassCard } from "./TiltGlassCard"

// Links with other names get a generic link icon
const SOCIAL_ICONS: Record<string, LucideIcon> = {
  LinkedIn: Linkedin,
  GitHub: Github,
  Instagram: Instagram,
}

export function Contact() {
  // Contact information - Email and social links (no phone number)
  const { email, handle, links } = content.profile
  const contactInfo = {
    email,
    handle,
    social: Object.entries(links).map(([name, url]) => {
      const Icon = SOCIAL_ICONS[name] ?? Link2
      return { name, url, icon: <Icon className="h-5 w-5" /> }
    }),
  }

  // Function to handle opening links
  const openLink = (url: string) => {
    window.open(url, "_blank", "noopener,noreferrer")
  }

  return (
    <div className="mx-auto mt-8 w-full">
      <TiltGlassCard
        maxTilt={12}
        data-testid="contact-card"
        className="w-full px-6 py-8 font-sans sm:px-10 md:px-16 md:py-12"
        flat="w-full rounded-3xl px-6 py-8 font-sans sm:px-10 md:px-16 md:py-12"
      >
        {/* Header Section */}
        <div className="mb-8 flex flex-col sm:flex-row sm:items-center sm:justify-between">
          <h2 className="text-foreground text-3xl font-semibold md:text-4xl">Contacts</h2>
          <span className="mt-2 min-w-0 [overflow-wrap:anywhere] sm:mt-0">{contactInfo.handle}</span>
        </div>

        {/* Email Section */}
        <div className="mt-8 flex flex-col md:mt-10">
          <button
            type="button"
            className="group mb-6 max-w-full cursor-pointer self-start text-left [overflow-wrap:anywhere]"
            onClick={() => openLink(`mailto:${contactInfo.email}`)}
          >
            <span className="text-base font-medium text-link hover:underline sm:text-lg">{contactInfo.email}</span>
          </button>

          {/* Social Links - Horizontal Layout */}
          <div className="flex flex-wrap gap-6">
            {contactInfo.social.map((social, index) => (
              <button
                type="button"
                key={index}
                className="group flex cursor-pointer items-center gap-3 transition-colors hover:text-link"
                onClick={() => openLink(social.url)}
              >
                {social.icon}
                <span className="text-base font-medium hover:underline">{social.name}</span>
              </button>
            ))}
          </div>
        </div>
      </TiltGlassCard>
    </div>
  )
}

export default Contact
