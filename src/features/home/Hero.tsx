import { useEffect, useRef, useState } from 'react'
import { usePreferences, wantsStillness } from '../../store/preferences'
import { drawSurface, SHAPES, type Shape } from './surface'

/** Pictures for each second. The page also has to scroll well on a small phone. */
const FEWEST_MS = 1000 / 61

/** A moving surface that the visitor can change, before anything has loaded. */
export default function Hero() {
  const canvas = useRef<HTMLCanvasElement>(null)
  const [shape, setShape] = useState<Shape>(SHAPES[0])
  // The colours come from the theme
  const theme = usePreferences(state => state.theme)

  useEffect(() => {
    const element = canvas.current!
    const ctx = element.getContext('2d')
    if (!ctx) return
    const style = getComputedStyle(element)
    const colours = ['--color-sun-1', '--color-sun-2', '--color-sun-3'].map(name => style.getPropertyValue(name).trim())
    let request = 0
    let isVisible = true
    let turn = 0.6
    let pull = 0
    let last = 0
    let time = 0

    const draw = () => {
      const ratio = Math.min(2, window.devicePixelRatio || 1)
      const { clientWidth: width, clientHeight: height } = element
      if (width === 0) return
      if (element.width !== Math.round(width * ratio)) element.width = Math.round(width * ratio)
      if (element.height !== Math.round(height * ratio)) element.height = Math.round(height * ratio)
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
      drawSurface(ctx, { width, height }, shape, { time, turn, colours })
    }
    const step = (now: number) => {
      request = requestAnimationFrame(step)
      const passed = now - last
      if (passed < FEWEST_MS / 2) return
      last = now
      const seconds = Math.min(0.05, passed / 1000)
      time += seconds
      turn += seconds * 0.12 + pull
      pull *= 0.9
      draw()
    }
    const start = () => {
      cancelAnimationFrame(request)
      if (wantsStillness() || !isVisible || document.hidden) return draw()
      last = performance.now()
      request = requestAnimationFrame(step)
    }

    let held: number | null = null
    const onDown = (event: PointerEvent) => { held = event.clientX }
    const onMove = (event: PointerEvent) => {
      if (held === null) return
      const way = (event.clientX - held) * 0.006
      held = event.clientX
      if (wantsStillness()) { turn += way; draw() } else pull = way
    }
    const onUp = () => { held = null }
    const watcher = new IntersectionObserver(([entry]) => { isVisible = entry.isIntersecting; start() })
    const sizes = new ResizeObserver(draw)
    watcher.observe(element)
    sizes.observe(element)
    element.addEventListener('pointerdown', onDown)
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    document.addEventListener('visibilitychange', start)
    start()
    return () => {
      cancelAnimationFrame(request)
      watcher.disconnect()
      sizes.disconnect()
      element.removeEventListener('pointerdown', onDown)
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      document.removeEventListener('visibilitychange', start)
    }
  }, [shape, theme])

  return (
    <div className="relative min-w-0">
      <canvas ref={canvas} role="img" aria-label={`A moving surface: ${shape.formula}`} className="w-full h-[clamp(15rem,42vh,26rem)] max-sm:h-52 cursor-grab touch-pan-y" />
      <div role="group" aria-label="Choose the surface" className="flex flex-wrap justify-center gap-2 mt-1">
        {SHAPES.map(one => (
          <button key={one.formula} className="key font-mono text-xs!" aria-pressed={shape === one} onClick={() => setShape(one)}>{one.formula}</button>
        ))}
      </div>
    </div>
  )
}
