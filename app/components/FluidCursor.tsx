"use client"

import { useEffect, useRef } from "react"
import { CURSOR_HEIGHT, CURSOR_WIDTH, createFluidCursor } from "../lib/fluidCursor"

export default function FluidCursor() {
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    const ctx = canvas?.getContext("2d")
    if (!canvas || !ctx) return

    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)")
    const cursor = createFluidCursor(ctx)
    let last: { x: number; y: number } | null = null

    // Listens on the window because the canvas sits behind the content and takes no pointer events
    const move = (e: PointerEvent) => {
      if (reducedMotion.matches) return
      const rect = canvas.getBoundingClientRect()
      const x = (e.clientX - rect.left) * (CURSOR_WIDTH / rect.width)
      const y = (e.clientY - rect.top) * (CURSOR_HEIGHT / rect.height)
      const from = last ?? { x, y }
      cursor.splat(from.x, from.y, x, y, performance.now())
      last = { x, y }
    }
    // Forget the position, so there is no streak when the pointer comes back
    const leave = () => {
      last = null
    }

    window.addEventListener("pointermove", move)
    document.documentElement.addEventListener("pointerleave", leave)
    return () => {
      window.removeEventListener("pointermove", move)
      document.documentElement.removeEventListener("pointerleave", leave)
      cursor.stop()
    }
  }, [])

  return (
    <canvas
      ref={canvasRef}
      data-testid="fluid-cursor"
      aria-hidden="true"
      width={CURSOR_WIDTH}
      height={CURSOR_HEIGHT}
      className="pointer-events-none fixed inset-0 z-0 h-full w-full blur-[16px] saturate-[1.4] motion-reduce:hidden"
    />
  )
}
