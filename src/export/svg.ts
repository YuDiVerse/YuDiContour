/**
 * Writes what is drawn on a canvas as SVG. It has only the calls that `src/render2d` and `src/text` use. All text
 * comes from boards of strangers, so everything that is not a number of ours goes through `escaped`.
 */

const escaped = (text: string) => text.replace(/[&<>"']/g, letter => `&#${letter.charCodeAt(0)};`)
  // Not allowed in XML at all
  // eslint-disable-next-line no-control-regex
  .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '')

/** Not every program that opens an SVG knows a colour with eight digits. */
function paintOf(name: 'fill' | 'stroke', colour: string): string {
  const [, rgb, alpha] = /^(#[0-9a-f]{6})([0-9a-f]{2})$/i.exec(colour) ?? []
  return rgb ? `${name}="${rgb}" ${name}-opacity="${short(parseInt(alpha, 16) / 255)}"` : `${name}="${escaped(colour)}"`
}

const short = (value: number) => String(Math.round(value * 100) / 100)

interface State {
  fillStyle: string
  strokeStyle: string
  lineWidth: number
  globalAlpha: number
  font: string
  textAlign: string
  textBaseline: string
  lineCap: string
  lineJoin: string
  dash: readonly number[]
  moved: [scale: number, x: number, y: number]
  /** How many groups with a clipping are open. */
  groups: number
}

const ANCHORS: Record<string, string> = { left: 'start', center: 'middle', right: 'end' }

export class SvgContext {
  fillStyle = '#000000'
  strokeStyle = '#000000'
  lineWidth = 1
  globalAlpha = 1
  font = '12px sans-serif'
  textAlign = 'left'
  textBaseline = 'alphabetic'
  lineCap = 'butt'
  lineJoin = 'miter'

  private dash: readonly number[] = []
  private parts: string[] = []
  private path = ''
  private stack: State[] = []
  private groups = 0
  private clips = 0
  private moved = [1, 0, 0] as [scale: number, x: number, y: number]
  private readonly size: { width: number; height: number }
  private readonly ruler: CanvasRenderingContext2D

  /** The letters of each family of fonts. */
  readonly letters = new Map<string, Set<string>>()

  /** `ruler` measures texts. */
  constructor(size: { width: number; height: number }, ruler: CanvasRenderingContext2D) {
    this.size = size
    this.ruler = ruler
  }

  /** Only a scale and a move, which is all that the board uses. */
  setTransform(a: number, _b: number, _c: number, _d: number, e: number, f: number) { this.moved = [a, e, f] }
  translate(x: number, y: number) {
    const [scale, left, top] = this.moved
    this.moved = [scale, left + scale * x, top + scale * y]
  }
  /** The same in both directions. */
  scale(by: number) {
    const [scale, x, y] = this.moved
    this.moved = [scale * by, x, y]
  }
  /** Around the point where the coordinates begin now. */
  rotate(angle: number) {
    const [, x, y] = this.moved
    this.parts.push(`<g transform="rotate(${short((angle * 180) / Math.PI)} ${short(x)} ${short(y)})">`)
    this.groups++
  }
  private x = (value: number) => short(value * this.moved[0] + this.moved[1])
  private y = (value: number) => short(value * this.moved[0] + this.moved[2])
  private long = (value: number) => short(value * this.moved[0])

  beginPath() { this.path = '' }
  moveTo(x: number, y: number) { this.path += `M${this.x(x)} ${this.y(y)}` }
  lineTo(x: number, y: number) { this.path += `L${this.x(x)} ${this.y(y)}` }
  quadraticCurveTo(ax: number, ay: number, x: number, y: number) { this.path += `Q${this.x(ax)} ${this.y(ay)} ${this.x(x)} ${this.y(y)}` }
  bezierCurveTo(ax: number, ay: number, bx: number, by: number, x: number, y: number) {
    this.path += `C${this.x(ax)} ${this.y(ay)} ${this.x(bx)} ${this.y(by)} ${this.x(x)} ${this.y(y)}`
  }
  closePath() { this.path += 'Z' }
  rect(x: number, y: number, width: number, height: number) {
    this.path += `M${this.x(x)} ${this.y(y)}h${this.long(width)}v${this.long(height)}h${this.long(-width)}Z`
  }
  roundRect(x: number, y: number, width: number, height: number, radius: number) {
    const r = this.long(radius)
    const [across, down] = [this.long(width - 2 * radius), this.long(height - 2 * radius)]
    this.path += `M${this.x(x + radius)} ${this.y(y)}h${across}a${r} ${r} 0 0 1 ${r} ${r}v${down}a${r} ${r} 0 0 1 -${r} ${r}h-${across}a${r} ${r} 0 0 1 -${r} -${r}v-${down}a${r} ${r} 0 0 1 ${r} -${r}Z`
  }
  /** Always a whole circle. */
  arc(x: number, y: number, radius: number) {
    const r = this.long(radius)
    this.path += `M${this.x(x + radius)} ${this.y(y)}A${r} ${r} 0 1 1 ${this.x(x - radius)} ${this.y(y)}A${r} ${r} 0 1 1 ${this.x(x + radius)} ${this.y(y)}Z`
  }

  private get opacity() { return this.globalAlpha < 1 ? ` opacity="${short(this.globalAlpha)}"` : '' }

  fill() { if (this.path) this.parts.push(`<path d="${this.path}" ${paintOf('fill', this.fillStyle)}${this.opacity}/>`) }
  stroke() {
    if (!this.path) return
    const dash = this.dash.length > 0 ? ` stroke-dasharray="${this.dash.map(this.long).join(' ')}"` : ''
    const join = this.lineJoin === 'round' ? ' stroke-linejoin="round"' : ''
    this.parts.push(`<path d="${this.path}" fill="none" ${paintOf('stroke', this.strokeStyle)} stroke-width="${this.long(this.lineWidth)}"${join}${dash}${this.opacity}/>`)
  }
  fillRect(x: number, y: number, width: number, height: number) {
    this.parts.push(`<rect x="${this.x(x)}" y="${this.y(y)}" width="${this.long(width)}" height="${this.long(height)}" ${paintOf('fill', this.fillStyle)}${this.opacity}/>`)
  }
  setLineDash(dash: readonly number[]) { this.dash = dash }

  measureText(text: string) {
    this.ruler.font = this.font
    return this.ruler.measureText(text)
  }
  fillText(text: string, x: number, y: number) { this.write(text, x, y, paintOf('fill', this.fillStyle)) }
  strokeText(text: string, x: number, y: number) {
    this.write(text, x, y, `fill="none" ${paintOf('stroke', this.strokeStyle)} stroke-width="${this.long(this.lineWidth)}" stroke-linejoin="round"`)
  }
  private write(text: string, x: number, y: number, paint: string) {
    const [, style, weight, size, family] = /^(?:(italic|oblique|normal) )?(?:(\w+) )?([\d.]+)px(?:\/\S+)? (.+)$/.exec(this.font) ?? []
    if (!size) return
    const name = family.split(',')[0].replace(/["']/g, '').trim()
    this.letters.set(name, new Set([...this.letters.get(name) ?? [], ...text]))
    const middle = this.textBaseline === 'middle' ? ' dominant-baseline="central"' : ''
    const slant = style && style !== 'normal' ? ` font-style="${style}"` : ''
    this.parts.push(`<text x="${this.x(x)}" y="${this.y(y)}" font-family="${escaped(family)}" font-size="${this.long(Number(size))}" font-weight="${weight ?? 400}"${slant} text-anchor="${ANCHORS[this.textAlign] ?? 'start'}"${middle} ${paint}${this.opacity} xml:space="preserve">${escaped(text)}</text>`)
  }

  save() {
    const { fillStyle, strokeStyle, lineWidth, globalAlpha, font, textAlign, textBaseline, lineCap, lineJoin, dash, moved, groups } = this
    this.stack.push({ fillStyle, strokeStyle, lineWidth, globalAlpha, font, textAlign, textBaseline, lineCap, lineJoin, dash, moved, groups })
  }
  restore() {
    const state = this.stack.pop()
    if (!state) return
    for (; this.groups > state.groups; this.groups--) this.parts.push('</g>')
    Object.assign(this, state)
  }
  clip() {
    const id = `c${++this.clips}`
    this.parts.push(`<clipPath id="${id}"><path d="${this.path}"/></clipPath><g clip-path="url(#${id})">`)
    this.groups++
  }

  drawImage(image: HTMLCanvasElement, fromX: number, fromY: number, fromWidth: number, fromHeight: number, x: number, y: number, width: number, height: number) {
    const canvas = Object.assign(document.createElement('canvas'), { width: Math.round(fromWidth), height: Math.round(fromHeight) })
    canvas.getContext('2d')!.drawImage(image, fromX, fromY, fromWidth, fromHeight, 0, 0, canvas.width, canvas.height)
    this.parts.push(`<image x="${this.x(x)}" y="${this.y(y)}" width="${this.long(width)}" height="${this.long(height)}" preserveAspectRatio="none" href="${canvas.toDataURL('image/png')}"/>`)
  }

  /** Every pixel of the image is a rectangle with sharp borders. The matrix goes from pixels of the image to pixels of the page. */
  drawPixels(image: HTMLCanvasElement, [a, b, c, d, e, f]: readonly [number, number, number, number, number, number]) {
    const [scale, x, y] = this.moved
    const matrix = [a * scale, b * scale, c * scale, d * scale, e * scale + x, f * scale + y].map(value => value.toPrecision(8))
    this.parts.push(`<image width="${image.width}" height="${image.height}" transform="matrix(${matrix.join(' ')})" style="image-rendering:pixelated"${this.opacity} href="${image.toDataURL('image/png')}"/>`)
  }

  /** `styles` are the fonts, and `width` and `height` the size of the picture in the pixels of the page. */
  finish(title: string, styles: string, width: number, height: number): string {
    while (this.stack.length > 0) this.restore()
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${short(width)}" height="${short(height)}" viewBox="0 0 ${short(this.size.width)} ${short(this.size.height)}" role="img">` +
      `<title>${escaped(title)}</title>${styles && `<style>${styles}</style>`}${this.parts.join('')}</svg>`
  }
}
