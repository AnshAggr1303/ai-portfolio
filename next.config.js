// The only third-party hosts the pages load from. Add a host here only when a component needs it.
const IMAGE_HOST = "hebbkx1anhila5yf.public.blob.vercel-storage.com" // landing logo
const FONT_CSS_HOST = "https://fonts.googleapis.com" // @import in ProfileCard
const FONT_FILE_HOST = "https://fonts.gstatic.com"

// `next dev` needs eval and a websocket for hot reload; production gets neither.
const isDev = process.env.NODE_ENV === "development"

const csp = [
  "default-src 'self'",
  // Next.js emits inline bootstrap scripts, and a per-request nonce would force every page to be
  // rendered dynamically, so inline is allowed. No third-party script hosts.
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""}`,
  // framer-motion and styled-jsx write inline styles
  `style-src 'self' 'unsafe-inline' ${FONT_CSS_HOST}`,
  `img-src 'self' https://${IMAGE_HOST}`,
  `font-src 'self' ${FONT_FILE_HOST}`,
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
    remotePatterns: [{ protocol: "https", hostname: IMAGE_HOST }],
    // Visitors get a file sized for their screen, as AVIF or WebP when the browser accepts it
    formats: ["image/avif", "image/webp"],
  },
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }]
  },
}

module.exports = nextConfig
