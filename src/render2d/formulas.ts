import { isVisibleIn, visibleArea, type Layout, type PlacedFrame } from '../core/board/layout'
import type { FormulaObject, Scene } from '../core/board/scene'
import { apply } from '../core/math/affine'
import { cssPolygon } from './cssPolygon'
import { length, type Vec, type Vec2 } from '../core/math/vec'
import type { ScreenSpace } from '../render3d/screen'
import { canShowFormulas, formulaElement, isFormulaKept, loadFormulas } from './formula'

/**
 * The formulas of all frames, as text of the page above the canvas. Text of the page is sharp at every
 * zoom, and a screen reader can read it.
 */

const DEFAULT_SIZE = 16
/** Text below a point leaves room for the number of the axis there. */
const CENTRED = { center: ' translate(-50%,-50%)', below: ' translate(-50%,19px)' }
/** Centred text can begin so many pixels before its point. */
const CENTRED_REACH = 200
/** Below this many pixels for a unit the text shrinks with the frame. */
const FULL_SIZE_FROM = 50
/** The same for a 3D frame and for one with another scale on each axis, whose height is less than this. */
const SMALL_SPACE = 250
const SMALLEST_TEXT = 4
/** New formulas may take this long in one picture. The rest follows in the next one. */
const TIME_MS = 8

interface Item {
  object: FormulaObject
  element: HTMLElement
  style: string
}

interface Group {
  scene: Scene
  element: HTMLElement
  clip: string
  /** Undefined until the formula is made. */
  items: (Item | undefined)[]
  objects: FormulaObject[]
}

export interface FormulaLayer {
  update(layout: Layout, spaces: readonly ScreenSpace[], scenes: Readonly<Record<string, Scene>>): void
  remove(): void
}

/** A frame with formulas, on the board or in space. */
interface Writer {
  id: string
  /** The frame on the board. In space it is the root. */
  placed: PlacedFrame
  /** Where a point of the frame is on the screen. */
  at(position: Vec): Vec2 | null
  /** The text gets this much smaller. */
  shrink: number
}

function writersOf({ frames }: Layout, spaces: readonly ScreenSpace[]): Writer[] {
  const shrinkFor = (unit: number) => Math.min(1, Math.sqrt(unit / FULL_SIZE_FROM))
  const shrinkIn = (height: number) => Math.min(1, Math.sqrt(height / SMALL_SPACE))
  return frames.filter(({ clip }) => clip).flatMap((placed): Writer[] => {
    const { frame, toScreen } = placed
    if (frame.mode === '2d') {
      const [across, up] = toScreen.basis.map(length)
      // A unit of years or grams says nothing about how near one is
      const isChart = Math.abs(across - up) > 0.01 * up
      return [{ id: frame.id, placed, at: ([x, y]) => apply(toScreen, [x, y]), shrink: isChart ? shrinkIn(placed.box.max[1] - placed.box.min[1]) : shrinkFor((across + up) / 2) }]
    }
    const space = spaces.find(one => one.placed === placed)
    return (space?.frames ?? []).map(({ frame: { id }, toWorld }) => ({
      id, placed,
      at(position) {
        const point = space!.camera.project(apply(toWorld, [position[0], position[1], position[2] ?? 0]))
        return point && [space!.corner[0] + point.x, space!.corner[1] + point.y]
      },
      // A picture in space keeps its text, unless the whole frame is small
      shrink: shrinkIn(space!.size.height),
    }))
  })
}

/** `redraw` is called when more formulas can be shown. */
export function createFormulaLayer(container: HTMLElement, redraw: () => void): FormulaLayer {
  const groups = new Map<string, Group>()
  let isRemoved = false
  let hasFailed = false

  function groupOf(id: string, scene: Scene): Group {
    const old = groups.get(id)
    if (old?.scene === scene) return old
    const objects = scene.filter(object => object.type === 'formula')
    const element = old?.element ?? container.appendChild(document.createElement('div'))
    element.className = 'formula-group'
    // While a slider moves most formulas stay the same, so their elements do too
    const items = objects.map((object, index) => {
      const item = old?.items[index]
      return item?.object.formula === object.formula ? { ...item, object, style: '' } : undefined
    })
    const used = new Set(items.map(item => item?.element))
    for (const item of old?.items ?? []) if (item && !used.has(item.element)) item.element.remove()
    const group: Group = { scene, element, clip: old?.clip ?? '', items, objects }
    groups.set(id, group)
    return group
  }

  function setStyle(item: Item, style: string) {
    if (item.style === style) return
    item.style = style
    item.element.style.cssText = style
  }

  return {
    update(layout, spaces, scenes) {
      const needed = writersOf(layout, spaces).filter(({ id }) => scenes[id]?.some(({ type }) => type === 'formula'))
      const ids = new Set(needed.map(({ id }) => id))
      for (const [id, { element }] of groups) {
        if (ids.has(id)) continue
        element.remove()
        groups.delete(id)
      }
      if (needed.length === 0) return
      if (!canShowFormulas()) {
        if (!hasFailed) {
          loadFormulas().catch(error => {
            console.error('Could not load KaTeX:', error)
            hasFailed = true
          }).finally(() => { if (!isRemoved) redraw() })
          return
        }
      }

      const end = performance.now() + TIME_MS
      let isUnfinished = false
      for (const { id, placed, at, shrink } of needed) {
        const { clip } = placed
        const group = groupOf(id, scenes[id])
        const path = cssPolygon(visibleArea(placed), [0, 0])
        if (path !== group.clip) group.element.style.clipPath = group.clip = path

        const above = framesAbove(layout, placed)
        group.objects.forEach((object, index) => {
          const { formula, position, color, size = DEFAULT_SIZE, align } = object
          let item = group.items[index]
          if (!item) {
            if (performance.now() > end && !isFormulaKept(formula)) {
              isUnfinished = true
              return
            }
            item = group.items[index] = { object, element: hasFailed ? plainText(formula) : formulaElement(formula), style: '' }
            group.element.append(item.element)
          }
          const point = at(position)
          if (!point) return setStyle(item, 'display:none')
          const [x, y] = point
          const text = Math.min(200, size) * shrink
          // Text ends below and right of its point, so nothing of it is visible from here on. Centred text reaches back a little
          const back = align ? CENTRED_REACH : 0
          if (text < SMALLEST_TEXT || x - back > clip!.max[0] || y - back > clip!.max[1] || !(x > -1e5 && y > -1e5)) return setStyle(item, 'display:none')
          const opacity = above.some(other => isVisibleIn(other, [x, y])) ? 0.12 : 1
          setStyle(item, `transform:translate(${x.toFixed(2)}px,${y.toFixed(2)}px)${align ? CENTRED[align] : ''};font-size:${text.toFixed(2)}px;${color ? `color:${color};` : ''}${opacity < 1 ? `opacity:${opacity};` : ''}`)
        })
      }
      if (isUnfinished) redraw()
    },

    remove() {
      isRemoved = true
      container.replaceChildren()
      groups.clear()
    },
  }
}

/** The frames that are drawn over this one. */
function framesAbove({ frames }: Layout, placed: PlacedFrame): PlacedFrame[] {
  return frames.slice(frames.indexOf(placed) + 1).filter(({ clip }) => clip !== null)
}

function plainText(text: string): HTMLElement {
  const element = document.createElement('span')
  element.textContent = text.slice(0, 1000)
  return element
}
