"use client"
import { content } from "../../../generated/content"
import { Photos } from "./photos"

const Crazy = () => {
  const { title, photos } = content.fun

  return (
    <div className="mx-auto w-full">
      <div className="mb-8">
        <h2 className="text-foreground text-3xl font-semibold md:text-4xl">{title}</h2>
      </div>
      <Photos photos={photos} />
    </div>
  )
}

export default Crazy
