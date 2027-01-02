"use client"

import ThemeSwitch from "./components/ThemeSwitch"
import { useThemed } from "./components/themed"
import { GlassSurface } from "@/components/ui/GlassSurface"
import { MotionConfig, motion, type Variants } from "framer-motion"
import { ArrowRight, BriefcaseBusiness, Github, Laugh, Layers, PartyPopper, UserRoundSearch, Loader2 } from "lucide-react"
import dynamic from "next/dynamic"
import Image from "next/image"
import { useRouter } from "next/navigation"
import { useState } from "react"
import { MAX_MESSAGE_CHARS } from "./lib/chatLimits"
import config from "../portfolio.config"
// Not content.ts: that would send this page every project and skill
import { profile } from "../generated/profile"

// Downloaded in the dark theme only. `loading` gives it a Suspense boundary of its own, so that
// switching theme never blanks the page while it arrives
const FluidCursor = dynamic(() => import("./components/FluidCursor"), { loading: () => null })

/* ---------- quick-question data ---------- */
const questions = {
  Me: "Who are you?",
  Projects: "What are your projects? ",
  Skills: "What are your skills? ",
  Fun: "What's the craziest thing you've ever done?",
  Contact: "How can I contact you?",
} as const

const questionConfig = (
  [
    { key: "Me", section: "profile", color: "#329696", icon: Laugh },
    { key: "Projects", section: "projects", color: "#3E9858", icon: BriefcaseBusiness },
    { key: "Skills", section: "skills", color: "#856ED9", icon: Layers },
    { key: "Fun", section: "fun", color: "#B95F9D", icon: PartyPopper },
    { key: "Contact", section: "contact", color: "#C19433", icon: UserRoundSearch },
  ] as const
).filter(({ section }) => config.sections[section])

/* hero animations */
const topElementVariants: Variants = {
  hidden: { opacity: 0, y: -60 },
  visible: { opacity: 1, y: 0, transition: { ease: "easeOut", duration: 0.8 } },
}
const bottomElementVariants: Variants = {
  hidden: { opacity: 0, y: 80 },
  visible: { opacity: 1, y: 0, transition: { ease: "easeOut", duration: 0.8, delay: 0.2 } },
}

/* ---------- component ---------- */
export default function Home() {
  const [input, setInput] = useState("")
  const [isNavigating, setIsNavigating] = useState(false)
  const [loadingQuery, setLoadingQuery] = useState<string | null>(null)
  const router = useRouter()
  // One tree for both themes, so that switching keeps the typed text and the switch keeps focus
  const classic = useThemed(true, false)
  const logoAlt = `${profile.firstName} Logo`

  const goToChat = async (query: string) => {
    setIsNavigating(true)
    setLoadingQuery(query)

    // Small delay to show loading state
    await new Promise(resolve => setTimeout(resolve, 300))

    router.push(`/chat?query=${encodeURIComponent(query)}`)
  }

  return (
    // reducedMotion="user" drops the slide-ins for visitors who ask for less motion
    <MotionConfig reducedMotion="user">
      <div className="relative flex min-h-screen flex-col items-center justify-center overflow-hidden px-4 py-16">
        {/* Loading Overlay */}
        {isNavigating && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            className="fixed inset-0 bg-black/20 backdrop-blur-sm z-50 flex items-center justify-center"
          >
            <Loader2 className="h-16 w-16 animate-spin text-primary" aria-label="Loading" />
          </motion.div>
        )}

        {/* giant faint name behind the bottom of the page. It is decoration and not text to read, so CSS
            draws it: its deliberately low contrast is then no accessibility failure */}
        <div
          aria-hidden="true"
          data-testid="watermark"
          data-name={profile.firstName}
          className="pointer-events-none absolute inset-x-0 bottom-0 flex select-none justify-center overflow-hidden whitespace-nowrap text-[min(300px,34vw)] font-extrabold leading-[0.8] text-white/[0.03] before:content-[attr(data-name)] light:font-black light:before:bg-gradient-to-b light:before:from-neutral-500/10 light:before:to-neutral-500/[0.03] light:before:bg-clip-text light:before:text-transparent"
        />

        {!classic && <FluidCursor />}

        <div className="absolute right-4 top-6 z-20 flex h-8 items-center gap-2 sm:right-8 sm:gap-2.5">
          <ThemeSwitch />
          {/* icon only on phones, where the full button would run into the left-hand pill */}
          <a
            href={config.repoUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="flex h-8 w-8 items-center justify-center gap-2 rounded-[10px] bg-input text-sm font-medium shadow-surface transition-colors hover:bg-white/[0.14] light:border light:border-gray-200 light:bg-[#f7f8fa] light:shadow-none light:hover:bg-gray-100 sm:w-[130px]"
          >
            <Github aria-hidden="true" className="h-4 w-4" />
            <span className="sr-only sm:not-sr-only">GitHub Repo</span>
          </a>
        </div>

        {config.sections.internship && (
          <button
            type="button"
            onClick={() => goToChat("Are you looking for an internship?")}
            disabled={isNavigating}
            className="absolute left-4 top-[23px] z-20 flex h-[34px] w-[186px] items-center justify-center gap-2 whitespace-nowrap rounded-full bg-input text-sm font-medium shadow-surface transition-colors hover:bg-white/[0.14] disabled:opacity-50 light:border light:border-gray-200 light:bg-white light:shadow-md light:hover:bg-gray-50 sm:left-6 max-[359px]:w-[170px]"
          >
            <span className="relative flex h-2 w-2">
              <span className="absolute inline-flex h-full w-full rounded-full bg-available opacity-70 motion-safe:animate-ping" />
              <span className="relative inline-flex h-2 w-2 rounded-full bg-available" />
            </span>
            Looking for a talent?
          </button>
        )}

        {/* header */}
        <motion.div
          className="relative z-10 mb-10 flex flex-col items-center text-center"
          variants={topElementVariants}
          initial="hidden"
          animate="visible"
        >
          {classic ? (
            <div data-testid="logo-tile" className="mb-6 h-20 w-20 rounded-2xl bg-white p-2 shadow-lg">
              <Image
                src={config.logo.light}
                alt={logoAlt}
                width={132}
                height={85}
                className="h-full w-full object-contain"
                priority
              />
            </div>
          ) : (
            <Image
              src={config.logo.dark}
              alt={logoAlt}
              width={132}
              height={85}
              className="mb-6 h-[85px] w-[132px] object-contain drop-shadow-[0_4px_6px_rgba(0,0,0,0.25)]"
              priority
            />
          )}
          <h2 className="text-xl font-semibold light:md:text-2xl">Hey, I&apos;m {profile.firstName} 👋</h2>
          <h1 className="text-5xl font-extrabold tracking-[-1.5px] light:font-bold light:tracking-normal sm:text-[72px] sm:leading-[1.15] sm:tracking-[-2.5px]">
            AI Portfolio
          </h1>
        </motion.div>

        {/* input + quick buttons */}
        <motion.div
          variants={bottomElementVariants}
          initial="hidden"
          animate="visible"
          className="relative z-10 flex w-full flex-col items-center"
        >
          {/* free-form question */}
          <form
            onSubmit={(e) => {
              e.preventDefault()
              if (input.trim() && !isNavigating) goToChat(input.trim())
            }}
            className="w-full max-w-[512px]"
          >
            <GlassSurface
              radius={32}
              // The ring goes round the whole pill: the input inside it has no visible edge
              className="flex h-[62px] items-center pl-6 pr-2 light:shadow-sm has-[input:focus-visible]:outline has-[input:focus-visible]:outline-2 has-[input:focus-visible]:outline-offset-2 has-[input:focus-visible]:outline-link"
            >
              <input
                type="text"
                maxLength={MAX_MESSAGE_CHARS}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="Ask me anything…"
                aria-label="Ask me anything"
                disabled={isNavigating}
                className="h-full min-w-0 flex-1 bg-transparent text-base placeholder:text-muted-foreground focus:outline-none disabled:opacity-50"
              />
              <button
                type="submit"
                disabled={!input.trim() || isNavigating}
                aria-label="Submit question"
                className="flex h-[46px] w-[46px] shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-70"
              >
                {isNavigating && loadingQuery === input.trim() ? (
                  <Loader2 className="h-5 w-5 animate-spin" />
                ) : (
                  <ArrowRight className="h-5 w-5" />
                )}
              </button>
            </GlassSurface>
          </form>

          {/* quick-question tiles: one row from md up, three and two on phones */}
          <div className="mt-6 flex w-full max-w-[407px] flex-wrap justify-center gap-4 md:max-w-[689px]">
            {questionConfig.map(({ key, color, icon: Icon }) => {
              const loading = isNavigating && loadingQuery === questions[key]
              return (
                <GlassSurface
                  key={key}
                  radius={16}
                  className="h-[82px] w-[calc((100%-2rem)/3)] light:text-gray-700 light:[--surface:#f7f8fa] md:w-[125px]"
                >
                  <button
                    type="button"
                    onClick={() => goToChat(questions[key])}
                    disabled={isNavigating}
                    className="flex h-full w-full cursor-pointer flex-col items-center justify-center gap-1.5 rounded-[inherit] text-sm font-medium disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {loading ? (
                      <Loader2 size={22} className="animate-spin" color={color} />
                    ) : (
                      <Icon size={22} strokeWidth={2} color={color} />
                    )}
                    <span>{loading ? "Loading..." : key}</span>
                  </button>
                </GlassSurface>
              )
            })}
          </div>
        </motion.div>
      </div>
    </MotionConfig>
  )
}
