import { ImageResponse } from "next/og"
import config from "../portfolio.config"
import { logoImage } from "./lib/logoImage"

export const size = { width: 96, height: 96 }
export const contentType = "image/png"

// The dark drawing on a white tile stays visible on light and dark browser tabs
export default async function Icon() {
  const logo = await logoImage(config.logo.light, 88, 88)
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
          borderRadius: 20,
        }}
      >
        <img src={logo} width={88} height={88} alt="" />
      </div>
    ),
    size,
  )
}
