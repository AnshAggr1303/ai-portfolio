"use client"

import { useEffect, useRef, useSyncExternalStore, type HTMLAttributes } from "react"
// Not cn(): tailwind-merge is 8 kB that the landing page would download only for this file, and no
// caller's classes clash with the ones here
import { clsx } from "clsx"
import { useThemed } from "../themed"
import { useGlassLibrary } from "./glassLibrary"

// docs/design-spec.md, "Glass cards". The fluid and aurora zeros keep the rainbow aura off.
export const GLASS_PROPS = {
  refraction: 88,
  thickness: 88,
  bevelWidth: 8,
  frost: 24,
  dispersion: 96,
  sheen: 24,
  lightAngle: 24,
  darkness: 8,
  rim: 24,
  fluidBrightness: 0,
  fluidSpeed: 88,
  fluidScale: 56,
  fluidAuraWidth: 0,
  fluidCenter: 0,
  auroraFlow: 0,
  hoverBrightness: 200,
  lightTrackingStrength: 100,
  shockwaveStrength: 96,
} as const

const REDUCED_MOTION = "(prefers-reduced-motion: reduce)"
const FORWARDED_EVENTS = ["pointerenter", "pointermove", "pointerleave", "pointerdown"] as const

let webgl2: boolean | undefined

// Asked once: every probe creates a GL context and browsers only allow a handful
function hasWebGL2() {
  if (webgl2 === undefined) {
    const gl = document.createElement("canvas").getContext("webgl2")
    gl?.getExtension("WEBGL_lose_context")?.loseContext()
    webgl2 = gl !== null
  }
  return webgl2
}

function subscribe(onChange: () => void) {
  const query = window.matchMedia(REDUCED_MOTION)
  query.addEventListener("change", onChange)
  return () => query.removeEventListener("change", onChange)
}

const canUseGlass = () => !window.matchMedia(REDUCED_MOTION).matches && hasWebGL2()

const never = () => false

// The server cannot know either answer, so it renders the CSS fallback
export function useCanUseGlass() {
  // The classic theme has no glass at all, so it does not even probe for WebGL
  return useSyncExternalStore(subscribe, useThemed(never, canUseGlass), never)
}

type GlassSurfaceProps = HTMLAttributes<HTMLDivElement> & {
  // Limited to the spec radii above bevelWidth, which the glass shader needs
  radius?: 12 | 16 | 24 | 28 | 32
  // false keeps the CSS surface even where WebGL works
  glass?: boolean
}

// A card with a glass hull behind its content, so buttons and links inside stay clickable.
export function GlassSurface({ radius = 24, glass: wanted = true, className, style, children, ...props }: GlassSurfaceProps) {
  const cardRef = useRef<HTMLDivElement>(null)
  const layerRef = useRef<HTMLDivElement>(null)
  const supported = useCanUseGlass()
  // The CSS fallback stays on screen until the glass has downloaded
  const library = useGlassLibrary(wanted && supported)
  const glass = library !== null

  // The hull is behind the content and never sees the pointer itself, so pass the card's events on
  useEffect(() => {
    const card = cardRef.current
    if (!glass || !card) return
    const forward = (event: PointerEvent) => {
      // These copies do not bubble, so they cannot come back to this listener
      layerRef.current?.firstElementChild?.dispatchEvent(
        new PointerEvent(event.type, {
          clientX: event.clientX,
          clientY: event.clientY,
          pointerType: event.pointerType,
        }),
      )
    }
    FORWARDED_EVENTS.forEach((type) => card.addEventListener(type, forward))
    return () => FORWARDED_EVENTS.forEach((type) => card.removeEventListener(type, forward))
  }, [glass])

  return (
    <div
      {...props}
      ref={cardRef}
      // isolate keeps the -z-10 layer above this card's own parent backgrounds
      className={clsx("relative isolate", className)}
      style={{ borderRadius: radius, ...style }}
    >
      <div
        ref={layerRef}
        aria-hidden="true"
        data-glass={glass ? "webgl" : "fallback"}
        // Border and fill belong to the fallback only: a glass hull must stay bare
        className={clsx("pointer-events-none absolute inset-0 -z-10 rounded-[inherit]", !glass && "bg-card shadow-surface")}
      >
        {library && (
          // Inline styles, because the library's own stylesheet would override position classes
          <library.TactileGlassFx{...GLASS_PROPS} style={{ position: "absolute", inset: 0, borderRadius: "inherit" }} />
        )}
      </div>
      {children}
    </div>
  )
}
