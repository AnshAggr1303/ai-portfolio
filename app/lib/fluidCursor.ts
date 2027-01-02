// Port of docs/reference/fluid-cursor.js (dark values only: the light theme has no cursor).
// Soft splats that drift, spread and fade. Only the pointer makes them, and the loop sleeps
// when nothing is left, so an idle page costs nothing.

export const CURSOR_WIDTH = 1280
export const CURSOR_HEIGHT = 820
const MAX_SPLATS = 120
const FRAME_MS = 1000 / 60

interface Splat {
  x: number
  y: number
  vx: number
  vy: number
  r: number
  life: number
  h: number
}

// Colours stay in the background's band: teal -> blue -> indigo -> violet (185 to 265)
const hue = (t: number) => 225 + 40 * Math.sin(t * 0.0009)
const clamp = (v: number) => Math.max(-14, Math.min(14, v))

export function createFluidCursor(ctx: CanvasRenderingContext2D) {
  const parts: Splat[] = []
  let raf = 0
  let previous: number | null = null
  // Marks the canvas, and the chunk this code ships in. Tests may draw into a context without one
  ctx.canvas?.setAttribute("data-engine", "fluid-cursor-engine")

  const paint = (now: number) => {
    // The reference's numbers are per 60 Hz frame. Count the frames' worth of time that passed, so
    // the trail lasts as long on a slow machine or a 120 Hz screen.
    const steps = previous === null ? 1 : (now - previous) / FRAME_MS
    previous = now
    const drag = 0.94 ** steps
    const travel = (1 - drag) / 0.06 // 1 for one step

    ctx.globalCompositeOperation = "destination-out" // fade what is already drawn
    ctx.fillStyle = `rgba(0,0,0,${1 - drag})`
    ctx.fillRect(0, 0, CURSOR_WIDTH, CURSOR_HEIGHT)
    ctx.globalCompositeOperation = "screen" // screen never blows out to white
    for (let i = parts.length - 1; i >= 0; i--) {
      const p = parts[i]
      p.x += p.vx * travel
      p.y += p.vy * travel
      p.vx *= drag
      p.vy *= drag
      p.r += 1.1 * steps
      p.life -= 0.014 * steps
      if (p.life <= 0) {
        parts.splice(i, 1)
        continue
      }
      const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.r)
      // Fainter when frames come faster than 60 Hz, so they don't pile up into a brighter trail
      g.addColorStop(0, `hsla(${p.h},90%,58%,${0.17 * p.life * Math.min(1, steps)})`)
      g.addColorStop(1, `hsla(${p.h},85%,60%,0)`)
      ctx.fillStyle = g
      ctx.beginPath()
      ctx.arc(p.x, p.y, p.r, 0, 6.2832)
      ctx.fill()
    }
    if (!parts.length) {
      ctx.clearRect(0, 0, CURSOR_WIDTH, CURSOR_HEIGHT)
      raf = 0 // sleep
      previous = null
      return
    }
    raf = requestAnimationFrame(paint)
  }

  return {
    splat(x0: number, y0: number, x1: number, y1: number, t: number) {
      const dx = x1 - x0
      const dy = y1 - y0
      const n = Math.max(1, Math.min(8, Math.ceil(Math.hypot(dx, dy) / 14))) // fill gaps on fast moves
      for (let k = 1; k <= n; k++) {
        const f = k / n
        parts.push({ x: x0 + dx * f, y: y0 + dy * f, vx: clamp(dx * 0.3), vy: clamp(dy * 0.3), r: 26, life: 1, h: hue(t + k * 6) })
      }
      while (parts.length > MAX_SPLATS) parts.shift()
      if (!raf) raf = requestAnimationFrame(paint) // wake up
    },
    stop() {
      cancelAnimationFrame(raf)
      raf = 0
      previous = null
      parts.length = 0
    },
  }
}
