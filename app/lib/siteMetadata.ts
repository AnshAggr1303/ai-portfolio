// Page title and description, taken from content/profile.md so a clone of the template
// never shows someone else's name in a tab or a link preview.
import type { Metadata } from "next"
import { content } from "../../generated/content"
import config from "../../portfolio.config"

const { name, role, tagline } = content.profile

export const siteTitle = config.siteTitle ?? `${name} - AI Portfolio`
export const siteDescription = `${role}. ${tagline}`

export const siteMetadata: Metadata = {
  // Link previews need absolute image addresses. Netlify sets URL during its build.
  metadataBase: process.env.URL ? new URL(process.env.URL) : undefined,
  title: siteTitle,
  description: siteDescription,
  openGraph: { type: "website", siteName: name, title: siteTitle, description: siteDescription },
  // Next.js reuses the Open Graph image for Twitter
  twitter: { card: "summary_large_image", title: siteTitle, description: siteDescription },
}
