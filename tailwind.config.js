// Colour from a CSS variable that still accepts Tailwind opacity modifiers such as bg-input/30
const token = (name) => `color-mix(in srgb, var(${name}) calc(<alpha-value> * 100%), transparent)`

/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    "./pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./components/**/*.{js,ts,jsx,tsx,mdx}",
    "./app/**/*.{js,ts,jsx,tsx,mdx}",
    "*.{js,ts,jsx,tsx,mdx}",
  ],
  // `dark:` variants follow the visitor's chosen theme, not the OS setting
  darkMode: ["selector", '[data-theme="dark"]'],
  theme: {
    extend: {
      colors: {
        border: token("--hairline"),
        input: token("--elevated"),
        ring: token("--accent"),
        background: token("--page-bg"),
        foreground: token("--text-primary"),
        primary: { DEFAULT: token("--accent"), foreground: token("--on-accent") },
        secondary: { DEFAULT: token("--elevated"), foreground: token("--text-primary") },
        destructive: { DEFAULT: token("--destructive"), foreground: token("--on-accent") },
        muted: { DEFAULT: token("--elevated"), foreground: token("--text-secondary") },
        accent: { DEFAULT: token("--elevated"), foreground: token("--text-primary") },
        popover: { DEFAULT: token("--surface"), foreground: token("--text-primary") },
        card: { DEFAULT: token("--surface"), foreground: token("--text-primary") },
        subtle: token("--text-muted"),
        link: token("--link"),
        available: { DEFAULT: token("--available"), bg: token("--available-bg") },
      },
      fontFamily: {
        sans: ["var(--font-inter)", "system-ui", "sans-serif"],
        mono: ["var(--font-jetbrains-mono)", "ui-monospace", "monospace"],
      },
      borderRadius: {
        lg: "var(--radius-12)",
        md: "calc(var(--radius-12) - 2px)",
        sm: "var(--radius-8)",
      },
      boxShadow: {
        surface: "var(--surface-shadow)",
      },
      animation: {
        spin: "spin 1s linear infinite",
      },
    },
  },
  plugins: [
    // `light:` styles the classic theme; the plain utilities draw the dark one
    ({ addVariant }) => addVariant("light", ':root[data-theme="light"] &'),
  ],
}
