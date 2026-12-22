"use client"

import { useEffect, useRef, type ComponentProps, type PointerEvent } from "react"
import { GlassSurface } from "./GlassSurface"

const REST = { x: 0, y: 0, scale: 1 }

type TiltGlassCardProps = ComponentProps<typeof GlassSurface> & {
  // Degrees, per card in docs/design-spec.md, "Glass cards"
  maxTilt: number
}

// A GlassSurface that leans towards the pointer, with the same physics as TactileCreditCard.
export function TiltGlassCard({ maxTilt, ...props }: TiltGlassCardProps) {
  const motion = useRef({ current: { ...REST }, target: REST, hover: false, frame: 0 })

  useEffect(() => {
    const state = motion.current
    return () => cancelAnimationFrame(state.frame)
  }, [])

  const animate = (card: HTMLElement) => {
    const state = motion.current
    if (state.frame) return
    const step = () => {
      const { current, target, hover } = state
      const ease = hover ? 0.12 : 0.08
      current.x += (target.x - current.x) * ease
      current.y += (target.y - current.y) * ease
      current.scale += (target.scale - current.scale) * ease
      const moving =
        Math.abs(target.x - current.x) > 0.01 ||
        Math.abs(target.y - current.y) > 0.01 ||
        Math.abs(target.scale - current.scale) > 0.001
      card.style.transform =
        hover || moving
          ? `perspective(1000px) rotateX(${current.x.toFixed(2)}deg) rotateY(${current.y.toFixed(2)}deg) scale3d(${current.scale.toFixed(3)}, ${current.scale.toFixed(3)}, 1)`
          : ""
      state.frame = hover || moving ? requestAnimationFrame(step) : 0
    }
    state.frame = requestAnimationFrame(step)
  }

  const lean = (event: PointerEvent<HTMLDivElement>) => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return
    const card = event.currentTarget
    const box = card.getBoundingClientRect()
    const clamp = (value: number) => Math.max(-1, Math.min(1, value))
    const nx = clamp((event.clientX - (box.left + box.width / 2)) / (box.width / 2))
    const ny = clamp((event.clientY - (box.top + box.height / 2)) / (box.height / 2))
    motion.current.hover = true
    motion.current.target = { x: -ny * maxTilt * 0.92, y: nx * maxTilt * 1.08, scale: 1.03 }
    animate(card)
  }

  const settle = (event: PointerEvent<HTMLDivElement>) => {
    motion.current.hover = false
    motion.current.target = REST
    animate(event.currentTarget)
  }

  return (
    <GlassSurface
      {...props}
      data-max-tilt={maxTilt}
      onPointerEnter={lean}
      onPointerMove={lean}
      onPointerLeave={settle}
      onPointerCancel={settle}
      // A finger never "leaves", so lifting it has to level the card
      onPointerUp={(event) => event.pointerType === "touch" && settle(event)}
    />
  )
}
