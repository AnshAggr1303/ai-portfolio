"use client"

import { useEffect, useSyncExternalStore } from "react"

// The only way to tactile-glass-ui: a dynamic import, so the light theme never downloads it
type GlassLibrary = typeof import("tactile-glass-ui")

let library: GlassLibrary | null = null
let pending: Promise<void> | undefined
const listeners = new Set<() => void>()

function load() {
  pending ??= import("tactile-glass-ui").then(
    (loaded) => {
      library = loaded
      listeners.forEach((listener) => listener())
    },
    // The CSS fallback stays, and the next card to appear tries again
    () => {
      pending = undefined
    },
  )
}

function subscribe(onChange: () => void) {
  listeners.add(onChange)
  return () => {
    listeners.delete(onChange)
  }
}

/** The library once it has arrived, or null while it is not wanted or still on its way */
export function useGlassLibrary(wanted: boolean): GlassLibrary | null {
  useEffect(() => {
    if (wanted) load()
  }, [wanted])
  const loaded = useSyncExternalStore(subscribe, () => library, () => null)
  return wanted ? loaded : null
}
