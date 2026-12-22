// Server only. The image generator can't read WebP, so the logo from portfolio.config.ts
// (WebP, SVG or PNG) is redrawn as a PNG of the size it will be shown at.
import { join } from "node:path"
import sharp from "sharp"

export async function logoImage(path: string, width: number, height: number) {
  // density only matters for SVG: it is drawn large first, so scaling it stays sharp
  const png = await sharp(join(process.cwd(), "public", path), { density: 300 })
    .resize(width, height, { fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .png()
    .toBuffer()
  return `data:image/png;base64,${png.toString("base64")}`
}
