// `next dev` needs eval and a websocket for hot reload; production gets neither.
const isDev = process.env.NODE_ENV === "development"

const csp = [
  "default-src 'self'",
  // Next.js emits inline bootstrap scripts, and a per-request nonce would force every page to be
  // rendered dynamically, so inline is allowed. No third-party script hosts.
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""}`,
  // framer-motion and styled-jsx write inline styles
  "style-src 'self' 'unsafe-inline'",
  // No third-party hosts: every picture is in public/
  "img-src 'self'",
  // next/font serves the fonts from this origin
  "font-src 'self'",
  // Gemini is called from the server only, so the browser never needs another origin
  `connect-src 'self'${isDev ? " ws:" : ""}`,
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ")

const securityHeaders = [
  { key: "Content-Security-Policy", value: csp },
  // No includeSubDomains: on a custom domain it would also affect sites this repo doesn't own
  { key: "Strict-Transport-Security", value: "max-age=63072000" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()" },
]

/** @type {import('next').NextConfig} */
const nextConfig = {
  eslint: {
    ignoreDuringBuilds: true,
  },
  typescript: {
    ignoreBuildErrors: true,
  },
  images: {
    // Visitors get a file sized for their screen, as AVIF or WebP when the browser accepts it
    formats: ["image/avif", "image/webp"],
  },
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }]
  },
}

module.exports = nextConfig
