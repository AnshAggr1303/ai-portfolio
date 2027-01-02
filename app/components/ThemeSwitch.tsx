"use client"

import { Moon, Sun } from "lucide-react"
import type { MouseEvent } from "react"
import { flushSync } from "react-dom"
import { useTheme } from "./ThemeProvider"
import styles from "./ThemeSwitch.module.css"

/** The new theme grows from the middle of the switch until it reaches the farthest corner */
function aimReveal(button: HTMLElement) {
  const { left, top, width, height } = button.getBoundingClientRect()
  const x = left + width / 2
  const y = top + height / 2
  const radius = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y))
  const { style } = document.documentElement
  style.setProperty("--reveal-x", `${x}px`)
  style.setProperty("--reveal-y", `${y}px`)
  style.setProperty("--reveal-radius", `${radius}px`)
}

export default function ThemeSwitch() {
  const { theme, setTheme } = useTheme()

  const toggle = (event: MouseEvent<HTMLButtonElement>) => {
    // Reads the page, not this render's `theme`: a second click can come before the first has landed.
    // flushSync puts the new label and knob on screen before the browser takes its "after" picture.
    const flip = () =>
      flushSync(() => setTheme(document.documentElement.dataset.theme === "dark" ? "light" : "dark"))

    if (!document.startViewTransition || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      flip()
      return
    }
    aimReveal(event.currentTarget)
    // A second click skips the running reveal, which rejects `ready`: expected, not an error.
    // Optional, because a stand-in for the API may return nothing
    document.startViewTransition(flip)?.ready?.catch(() => {})
  }

  return (
    <button
      type="button"
      data-testid="theme-switch"
      aria-label={theme === "light" ? "Switch to dark theme" : "Switch to light theme"}
      onClick={toggle}
      // A click or tap leaves focus, the caret and a phone's keyboard where they were, so a visitor
      // can switch in the middle of typing. The keyboard still reaches the button with Tab
      onMouseDown={(event) => event.preventDefault()}
      className={`${styles.pill} ${styles[theme]}`}
    >
      <span aria-hidden="true" data-testid="theme-switch-knob" className={styles.knob} />
      <Sun aria-hidden="true" strokeWidth={2.2} className={styles.sun} />
      <Moon aria-hidden="true" strokeWidth={2.2} className={styles.moon} />
    </button>
  )
}
