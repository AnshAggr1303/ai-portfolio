import { ImageResponse } from "next/og"
import config from "../portfolio.config"
import { logoImage } from "./lib/logoImage"

export const size = { width: 180, height: 180 }
export const contentType = "image/png"

// Square and opaque: iOS rounds the corners itself and paints transparency black
export default async function AppleIcon() {
  const logo = await logoImage(config.logo.light, 148, 148)
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: "#ffffff",
        }}
      >
        <img src={logo} width={148} height={148} alt="" />
      </div>
    ),
    size,
  )
}
