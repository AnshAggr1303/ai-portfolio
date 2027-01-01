import type React from "react"
import type { Metadata } from "next"
import { Inter, JetBrains_Mono } from "next/font/google"
import { cookies } from "next/headers"
import "./globals.css"
import config from "../portfolio.config"
import { ThemeProvider } from "./components/ThemeProvider"
import { siteMetadata } from "./lib/siteMetadata"
import { resolveTheme, THEME_COOKIE, themeSchema } from "./lib/theme"

// Inter is a variable font, so every weight in the spec (400 to 800) comes with it
const inter = Inter({ subsets: ["latin"], variable: "--font-inter" })
const jetBrainsMono = JetBrains_Mono({ subsets: ["latin"], weight: "500", variable: "--font-jetbrains-mono" })

export const metadata: Metadata = siteMetadata

// A typo in portfolio.config.ts fails the build instead of reaching visitors
const defaultTheme = themeSchema.parse(config.defaultTheme)

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  // Read on the server so the first paint is already in the visitor's theme
  const theme = resolveTheme((await cookies()).get(THEME_COOKIE)?.value, defaultTheme)

  return (
    <html
      lang="en"
      className={`dark ${inter.variable} ${jetBrainsMono.variable}`}
      data-accent={config.accentPreset}
      data-theme={theme}
    >
      <body className="font-sans">
        <ThemeProvider initialTheme={theme}>{children}</ThemeProvider>
      </body>
    </html>
  )
}
