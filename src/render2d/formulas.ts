import { isVisibleIn, type Layout, type PlacedFrame } from '../core/board/layout'
import type { FormulaObject, Scene } from '../core/board/scene'
import { apply } from '../core/math/affine'
import { clipPolygon } from '../core/math/clip'
import { length } from '../core/math/vec'
import { canShowFormulas, formulaElement, isFormulaKept, loadFormulas } from './formula'

/**
 * The formulas of all frames, as text of the page above the canvas. Text of the page is sharp at every
 * zoom, and a screen reader can read it.
 */

const DEFAULT_SIZE = 16
/** Below this many pixels for a unit the text shrinks with the frame. */
const FULL_SIZE_FROM = 50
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
  update(layout: Layout, scenes: Readonly<Record<string, Scene>>): void
  remove(): void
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
    update(layout, scenes) {
      const needed = layout.frames.filter(({ frame, clip }) =>
        frame.mode === '2d' && clip && scenes[frame.id]?.some(({ type }) => type === 'formula'))
      const ids = new Set(needed.map(({ frame }) => frame.id))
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
      for (const placed of needed) {
        const { frame, toScreen, border, clip } = placed
        const group = groupOf(frame.id, scenes[frame.id])
        const path = `polygon(${clipPolygon(border, clip!).map(([x, y]) => `${x.toFixed(1)}px ${y.toFixed(1)}px`).join()})`
        if (path !== group.clip) group.element.style.clipPath = group.clip = path

        const unit = (length(toScreen.basis[0]) + length(toScreen.basis[1])) / 2
        const shrink = Math.min(1, Math.sqrt(unit / FULL_SIZE_FROM))
        const above = framesAbove(layout, placed)
        group.objects.forEach((object, index) => {
          const { formula, position, color, size = DEFAULT_SIZE } = object
          let item = group.items[index]
          if (!item) {
            if (performance.now() > end && !isFormulaKept(formula)) {
              isUnfinished = true
              return
            }
            item = group.items[index] = { object, element: hasFailed ? plainText(formula) : formulaElement(formula), style: '' }
            group.element.append(item.element)
          }
          const [x, y] = apply(toScreen, [position[0], position[1]])
          const text = Math.min(200, size) * shrink
          // Text ends below and right of its point, so nothing of it is visible from here on
          if (text < SMALLEST_TEXT || x > clip!.max[0] || y > clip!.max[1] || !(x > -1e5 && y > -1e5)) return setStyle(item, 'display:none')
          const opacity = above.some(other => isVisibleIn(other, [x, y])) ? 0.12 : 1
          setStyle(item, `transform:translate(${x.toFixed(2)}px,${y.toFixed(2)}px);font-size:${text.toFixed(2)}px;${color ? `color:${color};` : ''}${opacity < 1 ? `opacity:${opacity};` : ''}`)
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
