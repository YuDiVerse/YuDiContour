import { newFrame } from '../../core/board/create'
import type { Scene } from '../../core/board/scene'
import type { Camera } from '../../core/board/schema'
import { cameraFor, spaceOf, upVector } from '../../core/board/space'
import { orbited, type Look } from '../../core/math/orbit'
import type { Vec3 } from '../../core/math/vec'
import { readColours } from '../../render2d/colours'
import { createSpaceLayer } from '../../render3d/layer'

/** A 3D scene on the start page, without a board. It sways a little, and one can turn it. */

/** To each side, in radians, and how long the way there and back takes. */
const SWAY = 0.4
const SWAY_SECONDS = 26
const TURN_PER_PIXEL = 0.007
/** Points and lines have their sizes in pixels at this width of the stage. */
const USUAL_WIDTH = 1050
/** A slow machine shows a still picture instead of a jumping one. */
const SLOWEST_MS = 45
const MEASURED = 24

export interface StageParts {
  canvas: HTMLCanvasElement
  /** The words of the scene, above the canvas. */
  labels: HTMLElement
  /** The first picture is there. */
  onReady: () => void
  onSlow: () => void
}

export function createStage({ canvas, labels, onReady, onSlow }: StageParts) {
  const ctx = canvas.getContext('2d')!
  const layer = createSpaceLayer(redraw)
  const up = upVector('z')
  const root = newFrame({ id: 'stage', parentId: null, mode: '3d', origin: [0, 0, 0], bounds: { x: 0, y: 0, width: 1, height: 1 } })
  let frames = [root]
  let scenes: Record<string, Scene> = {}
  let look: Look = { position: root.camera.position as Vec3, target: root.camera.target as Vec3 }
  let colours = readColours(canvas)
  let words: { element: HTMLElement; position: Vec3 }[] = []
  let [isAwake, isMoving, isVisible, isHeld, isReady] = [false, false, true, false, false]
  let seconds = 0
  let request = 0
  let last = 0
  let times: number[] = []

  function redraw() { request ||= requestAnimationFrame(draw) }

  function draw(now: number) {
    request = 0
    const passed = now - last
    last = now
    const isSwaying = isMoving && isVisible && !isHeld && !document.hidden
    if (isSwaying && isReady) {
      // The first picture after a pause says nothing about the machine
      if (passed < 250) {
        seconds += passed / 1000
        times.push(passed)
      }
      if (times.length === MEASURED) {
        if (times.sort((a, b) => a - b)[MEASURED / 2] > SLOWEST_MS) onSlow()
        times = []
      }
    }
    paint()
    if (isSwaying && isReady) redraw()
  }

  function paint() {
    const { clientWidth, clientHeight } = canvas
    if (clientWidth === 0) return
    const pixelRatio = Math.min(2, window.devicePixelRatio || 1)
    const size = { width: Math.round(clientWidth * pixelRatio), height: Math.round(clientHeight * pixelRatio) }
    const turned = orbited(look, up, SWAY * Math.sin((2 * Math.PI * seconds) / SWAY_SECONDS), 0)
    const frame = { ...frames[0], camera: turned as Camera }

    const camera = cameraFor(frame.camera, 'z', { width: clientWidth, height: clientHeight })
    for (const { element, position } of words) {
      const place = camera.project(position)
      element.style.transform = place ? `translate(${place.x.toFixed(1)}px,${place.y.toFixed(1)}px)` : 'scale(0)'
    }

    if (!isAwake) return
    const { canvas: picture, cells } = layer.draw(
      [{ root: frame, frames: spaceOf([frame], frame), size, part: { left: 0, top: 0, ...size }, draft: null, texts: [], ground: colours.panel }],
      { frames, scenes, coordinatesOf: () => null, angles: 'pi', selectedId: null, colours, up: 'z', pixelRatio: pixelRatio * Math.max(0.5, clientWidth / USUAL_WIDTH), isBare: true, isStill: !isMoving },
    )
    const cell = cells.get(frame.id)
    if (!picture || !cell) return
    if (canvas.width !== size.width || canvas.height !== size.height) Object.assign(canvas, size)
    else ctx.clearRect(0, 0, size.width, size.height)
    ctx.drawImage(picture, cell.x, cell.y, cell.width, cell.height, 0, 0, size.width, size.height)
    if (isReady) return
    isReady = true
    onReady()
    if (isMoving) redraw()
  }

  function showWords(scene: Scene) {
    words = scene.flatMap(object => {
      if (object.type !== 'text') return []
      const element = document.createElement('span')
      element.textContent = object.text
      return [{ element, position: object.position as Vec3 }]
    })
    labels.replaceChildren(...words.map(({ element }) => element))
  }

  let pointer: { id: number; x: number; y: number } | null = null
  const onDown = (event: PointerEvent) => {
    if (event.button !== 0 || pointer) return
    pointer = { id: event.pointerId, x: event.clientX, y: event.clientY }
    isHeld = isAwake = true
    canvas.setPointerCapture(event.pointerId)
  }
  const onMove = (event: PointerEvent) => {
    if (pointer?.id !== event.pointerId) return
    look = orbited(look, up, -TURN_PER_PIXEL * (event.clientX - pointer.x), TURN_PER_PIXEL * (event.clientY - pointer.y))
    pointer = { id: pointer.id, x: event.clientX, y: event.clientY }
    redraw()
  }
  const onUp = (event: PointerEvent) => {
    if (pointer?.id !== event.pointerId) return
    pointer = null
    isHeld = false
    redraw()
  }
  const events = new AbortController()
  const { signal } = events
  canvas.addEventListener('pointerdown', onDown, { signal })
  canvas.addEventListener('pointermove', onMove, { signal })
  canvas.addEventListener('pointerup', onUp, { signal })
  canvas.addEventListener('pointercancel', onUp, { signal })
  document.addEventListener('visibilitychange', redraw, { signal })
  canvas.addEventListener('contextrestored', redraw, { signal })
  const watcher = new IntersectionObserver(([entry]) => {
    isVisible = entry.isIntersecting
    redraw()
  })
  watcher.observe(canvas)
  const sizes = new ResizeObserver(() => { cancelAnimationFrame(request); request = 0; paint(); if (isMoving) redraw() })
  sizes.observe(canvas)

  return {
    /** With a camera, another scene begins. Without one, only the numbers of this one changed. */
    show(scene: Scene, camera?: Camera) {
      scenes = { [root.id]: scene }
      frames = [{ ...root }]
      if (camera) {
        look = { position: camera.position as Vec3, target: camera.target as Vec3 }
        seconds = 0
      }
      showWords(scene)
      redraw()
    },
    /** Until then there are only the words, and nothing large loads. */
    wake() {
      isAwake = true
      redraw()
    },
    move(next: boolean) {
      isMoving = next
      times = []
      redraw()
    },
    readColours() {
      colours = readColours(canvas)
      redraw()
    },
    remove() {
      cancelAnimationFrame(request)
      events.abort()
      watcher.disconnect()
      sizes.disconnect()
      layer.remove()
      labels.replaceChildren()
      // The callbacks of the layer can still come
      request = -1
    },
  }
}

export type Stage = ReturnType<typeof createStage>
