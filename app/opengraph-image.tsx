import { ImageResponse } from "next/og"
import { content } from "../generated/content"
import config from "../portfolio.config"
import { logoImage } from "./lib/logoImage"
import { siteTitle } from "./lib/siteMetadata"

export const alt = siteTitle
export const size = { width: 1200, height: 630 }
export const contentType = "image/png"

// Background glows from docs/design-spec.md
const glows = [
  "radial-gradient(circle at 28% 38%, rgba(120,140,255,.22), transparent 36%)",
  "radial-gradient(circle at 72% 56%, rgba(255,255,255,.10), transparent 30%)",
  "radial-gradient(circle at 50% 82%, rgba(90,200,220,.16), transparent 32%)",
].join(", ")

export default async function OpenGraphImage() {
  const { firstName, role, tagline } = content.profile
  const logo = await logoImage(config.logo.dark, 264, 170)

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: "#141517",
          backgroundImage: glows,
          color: "#ffffff",
          textAlign: "center",
        }}
      >
        <img src={logo} width={264} height={170} alt="" />
        <div style={{ marginTop: 28, fontSize: 36 }}>{`Hey, I'm ${firstName}`}</div>
        {/* The built-in font has one weight, so a stroke stands in for the heading's bold */}
        <div style={{ fontSize: 112, letterSpacing: -3, WebkitTextStroke: "4px #ffffff" }}>AI Portfolio</div>
        <div style={{ marginTop: 16, maxWidth: 1040, fontSize: 30, color: "#9da0a6" }}>
          {`${role} | ${tagline}`}
        </div>
      </div>
    ),
    size,
  )
}
