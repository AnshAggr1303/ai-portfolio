"use client"

import { motion, AnimatePresence, MotionConfig, useDragControls, type PanInfo } from "framer-motion"
import {
  X,
  User2,
  Briefcase,
  ChevronRight,
  Sparkles,
  Trophy,
  Code,
  Clock,
  Heart,
  Zap
} from "lucide-react"
import { moreQuestions } from "@/constants/quickQuestions"
import { useLayoutEffect, useRef, useState } from "react"
import { cn } from "@/lib/utils"
import { useIsClassic } from "../ThemeProvider"
import { GlassSurface } from "../ui/GlassSurface"

interface MoreDrawerProps {
  onSendMessage: (message: string) => void
}

// Category icon and color mapping: iconColor for dark, classicIcon on a tint for light
const getCategoryConfig = (category: string) => {
  switch (category) {
    case "Professional":
      return { icon: Briefcase, iconColor: "text-green-400", classicIcon: "text-green-600", tint: "bg-green-500/10" }
    case "Achievements & Recognition":
      return { icon: Trophy, iconColor: "text-yellow-400", classicIcon: "text-yellow-600", tint: "bg-yellow-500/10" }
    case "Tech & Code":
      return { icon: Code, iconColor: "text-purple-400", classicIcon: "text-purple-600", tint: "bg-purple-500/10" }
    case "Journey & Timeline":
      return { icon: Clock, iconColor: "text-indigo-400", classicIcon: "text-indigo-600", tint: "bg-indigo-500/10" }
    case "Hobbies & Interests":
      return { icon: Heart, iconColor: "text-pink-400", classicIcon: "text-pink-600", tint: "bg-pink-500/10" }
    case "Quick Facts":
      return { icon: Zap, iconColor: "text-orange-400", classicIcon: "text-orange-600", tint: "bg-orange-500/10" }
    case "Me":
      return { icon: User2, iconColor: "text-blue-400", classicIcon: "text-blue-600", tint: "bg-blue-500/10" }
    default:
      return { icon: Sparkles, iconColor: "text-muted-foreground", classicIcon: "text-gray-600", tint: "bg-gray-500/10" }
  }
}

// One drawer for both themes: the light one is the original site's, with a row per question
const LOOKS = {
  glass: {
    overlay: "bg-black/60",
    sheet: "bg-[rgba(16,16,20,.72)] backdrop-blur-xl",
    close: "right-5 top-5 h-10 w-10 bg-[rgba(16,16,20,.9)] text-white hover:bg-black",
    handle: "bg-muted",
    list: "space-y-6",
    group: "divide-y divide-white/5 overflow-hidden rounded-2xl bg-muted",
    row: "py-3.5 focus-visible:-outline-offset-2",
    rowIdle: "hover:bg-muted",
    footer: "border-white/5",
  },
  classic: {
    overlay: "bg-black/20 backdrop-blur-md",
    sheet: "bg-white shadow-2xl",
    close: "right-6 top-6 h-9 w-9 border border-gray-200 bg-gray-100 text-gray-600 hover:bg-gray-200",
    handle: "bg-gray-300",
    list: "space-y-8",
    group: "space-y-2",
    row: "rounded-2xl py-4",
    rowIdle: "bg-gray-50 hover:bg-gray-100",
    footer: "border-gray-200 bg-gray-50",
  },
}

export default function MoreDrawer({ onSendMessage }: MoreDrawerProps) {
  const [open, setOpen] = useState(true) // Start open immediately
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const dialogRef = useRef<HTMLDialogElement>(null)
  const dragControls = useDragControls()
  const classic = useIsClassic()
  const look = classic ? LOOKS.classic : LOOKS.glass
  // A ref, because the second click of a double click arrives before any re-render
  const sentRef = useRef(false)

  // showModal puts the sheet above every transformed ancestor, keeps focus inside and returns it after
  useLayoutEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    dialog.showModal()
    return () => dialog.close()
  }, [])

  const handleQuestionClick = (question: string, id: string) => {
    if (sentRef.current) return
    sentRef.current = true
    setSelectedId(id)
    onSendMessage(question)
    // Close drawer after showing selection
    setTimeout(() => setOpen(false), 600)
  }

  const handleDragEnd = (_event: unknown, info: PanInfo) => {
    if (info.offset.y > 120 || info.velocity.y > 250) setOpen(false)
  }

  return (
    <MotionConfig reducedMotion="user">
      <dialog
        ref={dialogRef}
        aria-label="More options"
        onCancel={(event) => {
          event.preventDefault()
          setOpen(false)
        }}
        // Browsers may close on a repeated Escape; the effect's own close and reopen leaves it open
        onClose={(event) => !event.currentTarget.open && setOpen(false)}
        // clip, not hidden: focusing the sheet while it is still below the screen must not scroll to it
        className="m-0 h-full max-h-none w-full max-w-none overflow-clip bg-transparent p-0 text-foreground backdrop:bg-transparent"
      >
        {/* The dialog closes only once the sheet has slid away */}
        <AnimatePresence onExitComplete={() => dialogRef.current?.close()}>
          {open && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.25 }}
              data-testid="more-overlay"
              className={cn("flex h-full items-end justify-center", look.overlay)}
              onClick={(event) => event.target === event.currentTarget && setOpen(false)}
            >
              <motion.div
                initial={{ y: "100%" }}
                animate={{ y: 0 }}
                exit={{ y: "100%" }}
                transition={{ type: "spring", damping: 35, stiffness: 400, mass: 0.8 }}
                // Dragging starts on the header only, so the list keeps its own touch scrolling
                drag="y"
                dragControls={dragControls}
                dragListener={false}
                dragConstraints={{ top: 0, bottom: 0 }}
                dragElastic={{ top: 0, bottom: 0.3 }}
                onDragEnd={handleDragEnd}
                data-testid="more-sheet"
                // In dark the blur sits behind the glass so the rows stay readable over the chat
                className={cn("h-[85vh] w-full max-w-lg overflow-hidden rounded-t-[24px]", look.sheet)}
              >
                {/* 24px taller than the sheet: the glass keeps its radius and the bottom corners are cut off */}
                <GlassSurface radius={24} className="flex h-[calc(100%+24px)] flex-col pb-6">
                  <button
                    type="button"
                    aria-label="Close"
                    className={cn("absolute z-10 flex items-center justify-center rounded-full transition-colors", look.close)}
                    onClick={() => setOpen(false)}
                  >
                    <X className="h-5 w-5" />
                  </button>

                  <div
                    className="cursor-grab touch-none select-none px-6 pb-4 pt-3"
                    onPointerDown={(event) => dragControls.start(event)}
                  >
                    <div className={cn("mx-auto mb-4 h-1.5 w-10 rounded-full", look.handle)} />
                    <h2 className="pr-12 text-3xl font-bold tracking-tight">More Options</h2>
                    <p className="mt-1 text-base font-medium text-muted-foreground">
                      Choose what you&apos;d like to explore
                    </p>
                  </div>

                  <div data-testid="more-list" className={cn("flex-1 overflow-y-auto overscroll-contain px-6 pb-6", look.list)}>
                    {moreQuestions.map((group) => {
                      const { icon: CategoryIcon, iconColor, classicIcon, tint } = getCategoryConfig(group.category)

                      return (
                        <section key={group.category}>
                          {classic ? (
                            <div className="mb-4 flex items-center gap-3">
                              <div className={cn("flex h-10 w-10 items-center justify-center rounded-2xl", tint)}>
                                <CategoryIcon className={cn("h-5 w-5", classicIcon)} />
                              </div>
                              <h3 className="text-xl font-semibold tracking-tight">{group.category}</h3>
                            </div>
                          ) : (
                            <h3 className="mb-2 flex items-center gap-2 px-1 text-sm font-semibold text-muted-foreground">
                              <CategoryIcon className={`h-4 w-4 ${iconColor}`} />
                              {group.category}
                            </h3>
                          )}

                          {/* Dark: one rounded block per group, rows split by hairlines. Light: separate rows */}
                          <div className={look.group}>
                            {group.questions.map((item) => {
                              const selected = selectedId === item.id
                              return (
                                <button
                                  key={item.id}
                                  type="button"
                                  onClick={() => handleQuestionClick(item.question, item.id)}
                                  className={cn(
                                    "group flex w-full items-center justify-between gap-3 px-4 text-left text-base font-medium transition-colors",
                                    look.row,
                                    selected ? "bg-primary text-primary-foreground" : look.rowIdle,
                                  )}
                                >
                                  {item.label}
                                  <ChevronRight
                                    className={`h-5 w-5 flex-shrink-0 ${selected ? "" : "text-muted-foreground"}`}
                                  />
                                </button>
                              )
                            })}
                          </div>
                        </section>
                      )
                    })}
                  </div>

                  <p className={cn("border-t px-6 py-4 text-center text-xs font-medium text-muted-foreground", look.footer)}>
                    Drag down or tap outside to close
                  </p>
                </GlassSurface>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>
      </dialog>
    </MotionConfig>
  )
}
