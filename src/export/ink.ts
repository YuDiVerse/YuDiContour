import type { SvgContext } from './svg'

/**
 * Draws the formulas of the page into a picture. KaTeX makes them from texts, thin boxes and outlines, and the
 * browser already knows where each of them is. So nothing here has to know anything about LaTeX.
 */

/** A canvas, or the writer of an SVG. */
export type Surface = CanvasRenderingContext2D | SvgContext

const isSvg = (surface: Surface): surface is SvgContext => 'fillOutline' in surface

const isSeen = (colour: string) => colour !== 'transparent' && !/^rgba\(.*, 0\)$/.test(colour)

const SIDES = ['Top', 'Right', 'Bottom', 'Left'] as const

/** Lines of fractions and roots are borders. */
function drawBox(surface: Surface, element: Element, style: CSSStyleDeclaration) {
  const { left, top, right, bottom, width, height } = element.getBoundingClientRect()
  if (isSeen(style.backgroundColor)) {
    surface.fillStyle = style.backgroundColor
    surface.fillRect(left, top, width, height)
  }
  for (const side of SIDES) {
    const size = parseFloat(style[`border${side}Width`])
    if (!(size > 0) || style[`border${side}Style`] === 'none' || !isSeen(style[`border${side}Color`])) continue
    surface.fillStyle = style[`border${side}Color`]
    if (side === 'Top') surface.fillRect(left, top, width, size)
    else if (side === 'Bottom') surface.fillRect(left, bottom - size, width, size)
    else if (side === 'Left') surface.fillRect(left, top, size, height)
    else surface.fillRect(right - size, top, size, height)
  }
}

function drawText(surface: Surface, node: Text, style: CSSStyleDeclaration, fonts: Set<string>) {
  // KaTeX has letters without a width that only make room
  const text = node.data.replace(/[\u200b\u2060]/g, '')
  if (!text.trim()) return
  const range = document.createRange()
  range.selectNodeContents(node)
  const { left, top } = range.getBoundingClientRect()
  surface.font = `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`
  surface.fillStyle = style.color
  fonts.add(`${style.fontFamily.split(',')[0].replace(/["']/g, '').trim()} ${style.fontWeight} ${style.fontStyle}`)
  surface.fillText(text, left, top + surface.measureText(text).fontBoundingBoxAscent)
}

/** Roots and long brackets. Their outline is far too long, and the box around it cuts it off. */
function drawOutlines(surface: Surface, svg: SVGSVGElement, style: CSSStyleDeclaration, pixelRatio: number) {
  const { left, top, width, height } = svg.getBoundingClientRect()
  const outer = svg.parentElement!.getBoundingClientRect()
  surface.save()
  surface.beginPath()
  const [from, to] = [Math.max(left, outer.left), Math.min(left + width, outer.right)]
  surface.rect(from, top, to - from, height)
  surface.clip()
  surface.fillStyle = style.color
  for (const path of svg.querySelectorAll('path')) {
    const matrix = path.getScreenCTM()
    const data = path.getAttribute('d')
    if (!matrix || !data) continue
    if (isSvg(surface)) surface.fillOutline(data, matrix)
    else {
      const { a, b, c, d, e, f } = matrix
      surface.save()
      surface.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0)
      surface.transform(a, b, c, d, e, f)
      surface.fill(new Path2D(data))
      surface.restore()
    }
  }
  surface.restore()
}

const POINT = /(-?[\d.]+)px (-?[\d.]+)px/g

/** `container` lies at the corner of the window, and has the formulas of `render2d/formulas.ts`. Gives the fonts that it used. */
export function drawFormulas(surface: Surface, container: HTMLElement, pixelRatio: number): Set<string> {
  const fonts = new Set<string>()
  surface.textAlign = 'left'
  surface.textBaseline = 'alphabetic'
  for (const group of container.children as HTMLCollectionOf<HTMLElement>) {
    const corners = [...group.style.clipPath.matchAll(POINT)].map(([, x, y]) => [Number(x), Number(y)] as const)
    if (corners.length < 3) continue
    surface.save()
    surface.beginPath()
    corners.forEach(([x, y], index) => (index === 0 ? surface.moveTo(x, y) : surface.lineTo(x, y)))
    surface.closePath()
    surface.clip()
    for (const formula of group.children) {
      const outer = getComputedStyle(formula)
      if (outer.display === 'none') continue
      surface.globalAlpha = Number(outer.opacity)
      const visit = (node: Node) => {
        if (node instanceof Text) return drawText(surface, node, getComputedStyle(node.parentElement!), fonts)
        if (!(node instanceof Element) || node.classList.contains('katex-mathml')) return
        const style = getComputedStyle(node)
        if (style.display === 'none') return
        if (node instanceof SVGSVGElement) return drawOutlines(surface, node, style, pixelRatio)
        drawBox(surface, node, style)
        node.childNodes.forEach(visit)
      }
      visit(formula)
    }
    surface.restore()
  }
  return fonts
}

const asDataUrl = (blob: Blob) => new Promise<string>((resolve, reject) => {
  const reader = new FileReader()
  reader.onload = () => resolve(String(reader.result))
  reader.onerror = () => reject(reader.error)
  reader.readAsDataURL(blob)
})

/** The fonts as CSS, so that a file shows the formulas on every computer. */
export async function fontStyles(fonts: ReadonlySet<string>): Promise<string> {
  const rules = [...document.styleSheets].flatMap(sheet => {
    try {
      return [...sheet.cssRules].map(rule => ({ rule, base: sheet.href ?? location.href }))
    } catch {
      // A sheet of a browser extension
      return []
    }
  })
  const found = await Promise.all(rules.map(async ({ rule, base }) => {
    if (!(rule instanceof CSSFontFaceRule)) return ''
    const [family, weight, style] = ['font-family', 'font-weight', 'font-style'].map(name => rule.style.getPropertyValue(name).replace(/["']/g, '').trim())
    const number = weight === 'bold' ? '700' : weight === 'normal' || !weight ? '400' : weight
    if (!fonts.has(`${family} ${number} ${style || 'normal'}`)) return ''
    const [, address] = /url\("?([^")]+)"?\)/.exec(rule.style.getPropertyValue('src')) ?? []
    if (!address) return ''
    const url = address.startsWith('data:') ? address : await asDataUrl(await (await fetch(new URL(address, base))).blob())
    return `@font-face{font-family:"${family}";font-weight:${number};font-style:${style || 'normal'};src:url(${url})}`
  }))
  return found.join('')
}
