import assert from "node:assert/strict"
import { test, type TestContext } from "node:test"
import { createFluidCursor } from "../app/lib/fluidCursor"

// A canvas that only records the colours it is given, and animation frames run by hand
function setup(t: TestContext) {
  const hues: number[] = []
  const frames: FrameRequestCallback[] = []
  const nothing = () => {}
  const ctx = {
    fillRect: nothing,
    clearRect: nothing,
    beginPath: nothing,
    arc: nothing,
    fill: nothing,
    createRadialGradient: () => ({
      addColorStop: (_: number, colour: string) => hues.push(Number(colour.slice("hsla(".length).split(",")[0])),
    }),
  } as unknown as CanvasRenderingContext2D

  const original = { raf: globalThis.requestAnimationFrame, caf: globalThis.cancelAnimationFrame }
  globalThis.requestAnimationFrame = (frame) => frames.push(frame)
  globalThis.cancelAnimationFrame = () => {}
  t.after(() => {
    globalThis.requestAnimationFrame = original.raf
    globalThis.cancelAnimationFrame = original.caf
  })

  return { cursor: createFluidCursor(ctx), hues, frames }
}

// Returns how many frames ran before the loop stopped asking for more
function runUntilAsleep(frames: FrameRequestCallback[], frameMs: number) {
  let ran = 0
  while (frames.length && ran < 1000) frames.shift()!(1000 + ran++ * frameMs)
  return ran
}

test("nothing runs until the pointer moves, and the loop sleeps once the trail has faded", (t) => {
  const { cursor, frames } = setup(t)
  assert.equal(frames.length, 0)

  cursor.splat(0, 0, 100, 100, 0)
  assert.equal(frames.length, 1)

  // life drops by 0.014 per 60th of a second
  assert.equal(runUntilAsleep(frames, 1000 / 60), 72)

  cursor.splat(100, 100, 110, 110, 2000)
  assert.equal(frames.length, 1, "the next movement wakes it up")
})

test("the trail lasts as long on slow and fast screens as at 60 fps", (t) => {
  const { cursor, frames } = setup(t)
  for (const fps of [5, 10, 30, 60, 120, 144]) {
    cursor.splat(0, 0, 100, 100, 0)
    const seconds = runUntilAsleep(frames, 1000 / fps) / fps
    assert.ok(seconds >= 1.1 && seconds <= 1.5, `${fps} fps took ${seconds} s`)
  }
})

test("every colour is between teal and violet", (t) => {
  const { cursor, hues, frames } = setup(t)
  // One splat every 250 ms covers a whole turn of the hue wave (about 7 s)
  for (let time = 0; time < 8000; time += 250) {
    cursor.splat(0, 0, 10, 10, time)
    frames.shift()?.(time)
  }

  assert.ok(hues.every((h) => h >= 185 && h <= 265))
  assert.ok(Math.min(...hues) < 190 && Math.max(...hues) > 260, "the whole band is used")
})
