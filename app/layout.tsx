import type React from "react"
import type { Metadata } from "next"
import { Inter, JetBrains_Mono } from "next/font/google"
import "./globals.css"
import config from "../portfolio.config"

// Inter is a variable font, so every weight in the spec (400 to 800) comes with it
const inter = Inter({ subsets: ["latin"], variable: "--font-inter" })
const jetBrainsMono = JetBrains_Mono({ subsets: ["latin"], weight: "500", variable: "--font-jetbrains-mono" })

export const metadata: Metadata = {
  title: config.siteTitle,
  description: config.siteDescription,
  generator: 'v0.dev'
}

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <html lang="en" className={`dark ${inter.variable} ${jetBrainsMono.variable}`} data-accent={config.accentPreset}>
      <body className="font-sans">{children}</body>
    </html>
  )
}
