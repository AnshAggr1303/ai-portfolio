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
import { GlassSurface } from "../ui/GlassSurface"

interface MoreDrawerProps {
  onSendMessage: (message: string) => void
}

// Category icon and color mapping
const getCategoryConfig = (category: string) => {
  switch (category) {
    case "Professional":
      return { icon: Briefcase, iconColor: "text-green-400" }
    case "Achievements & Recognition":
      return { icon: Trophy, iconColor: "text-yellow-400" }
    case "Tech & Code":
      return { icon: Code, iconColor: "text-purple-400" }
    case "Journey & Timeline":
      return { icon: Clock, iconColor: "text-indigo-400" }
    case "Hobbies & Interests":
      return { icon: Heart, iconColor: "text-pink-400" }
    case "Quick Facts":
      return { icon: Zap, iconColor: "text-orange-400" }
    case "Me":
      return { icon: User2, iconColor: "text-blue-400" }
    default:
      return { icon: Sparkles, iconColor: "text-muted-foreground" }
  }
}

export default function MoreDrawer({ onSendMessage }: MoreDrawerProps) {
  const [open, setOpen] = useState(true) // Start open immediately
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const dialogRef = useRef<HTMLDialogElement>(null)
  const dragControls = useDragControls()

  // showModal puts the sheet above every transformed ancestor, keeps focus inside and returns it after
  useLayoutEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    dialog.showModal()
    return () => dialog.close()
  }, [])

  const handleQuestionClick = (question: string, id: string) => {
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
              className="flex h-full items-end justify-center bg-black/60"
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
                // The dark blur sits behind the glass so the rows stay readable over the chat
                className="h-[85vh] w-full max-w-lg overflow-hidden rounded-t-[24px] bg-[rgba(16,16,20,.72)] backdrop-blur-xl light:bg-white"
              >
                {/* 24px taller than the sheet: the glass keeps its radius and the bottom corners are cut off */}
                <GlassSurface radius={24} className="flex h-[calc(100%+24px)] flex-col pb-6">
                  <button
                    type="button"
                    aria-label="Close"
                    className="absolute right-5 top-5 z-10 flex h-10 w-10 items-center justify-center rounded-full bg-[rgba(16,16,20,.9)] text-white transition-colors hover:bg-black"
                    onClick={() => setOpen(false)}
                  >
                    <X className="h-5 w-5" />
                  </button>

                  <div
                    className="cursor-grab touch-none select-none px-6 pb-4 pt-3"
                    onPointerDown={(event) => dragControls.start(event)}
                  >
                    <div className="mx-auto mb-4 h-1.5 w-10 rounded-full bg-muted" />
                    <h2 className="pr-12 text-3xl font-bold tracking-tight">More Options</h2>
                    <p className="mt-1 text-base font-medium text-muted-foreground">
                      Choose what you&apos;d like to explore
                    </p>
                  </div>

                  <div data-testid="more-list" className="flex-1 space-y-6 overflow-y-auto overscroll-contain px-6 pb-6">
                    {moreQuestions.map((group) => {
                      const { icon: CategoryIcon, iconColor } = getCategoryConfig(group.category)

                      return (
                        <section key={group.category}>
                          <h3 className="mb-2 flex items-center gap-2 px-1 text-sm font-semibold text-muted-foreground">
                            <CategoryIcon className={`h-4 w-4 ${iconColor}`} />
                            {group.category}
                          </h3>

                          {/* One rounded block per group, rows split by hairlines */}
                          <div className="divide-y divide-white/5 light:divide-black/5 overflow-hidden rounded-2xl bg-muted">
                            {group.questions.map((item) => {
                              const selected = selectedId === item.id
                              return (
                                <button
                                  key={item.id}
                                  type="button"
                                  onClick={() => handleQuestionClick(item.question, item.id)}
                                  className={`group flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left text-base font-medium transition-colors focus-visible:-outline-offset-2 ${
                                    selected ? "bg-primary text-primary-foreground" : "hover:bg-muted"
                                  }`}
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

                  <p className="border-t border-white/5 light:border-black/5 px-6 py-4 text-center text-xs font-medium text-muted-foreground">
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
