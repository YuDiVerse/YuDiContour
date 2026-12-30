import type { PathSink } from '../core/math/clip'
import { SIGN_REACH, SIGN_SHADER, SIGNS, type Sign } from '../core/board/sign'
import { DOT, HEAD_OVERLAP, HEAD_WIDTH } from './objects'

/**
 * Draws curves, points and many arrows with WebGL, which takes about a tenth of the time of `stroke` for the same picture.
 *
 * All curves of a picture are drawn at once on a canvas of their own that is never in the page. Each
 * frame has a cell there, and its content is copied from the cell to the board. So frames can lie on
 * each other. Without a graphics card there is no layer, and the curves are strokes of the board canvas.
 */

/** A rectangle of the layer, in pixels of the screen. */
export interface Cell { x: number; y: number; width: number; height: number }

/** Three numbers for each point: x, y and the colour as four bytes. */
const NUMBERS = 3
/** Free pixels between two cells. The curves of a cell end a little outside it. */
const GAP = 16
/** The cells together may be this many times as high as the picture. More frames on each other than that is rare. */
const MOST_HEIGHTS = 4
/** Growing takes time, so the layer grows in large steps. */
const GROWTH = 512

/**
 * Each segment is a rectangle around it, and each pixel takes its strength from its distance to the
 * segment. Where two segments meet, the line halfway between them decides which one draws a pixel.
 * So corners are round, and no pixel is drawn twice.
 */
const VERTEX = `#version 300 es
in vec2 before; in vec2 a; in vec2 b; in vec2 after; in vec4 colour;
uniform vec2 size; uniform float radius;
flat out vec2 start; flat out vec2 way; flat out float len; flat out vec4 paint;
flat out vec2 firstCut; flat out vec2 lastCut; flat out vec2 isEnd;
vec2 along(vec2 v) { float l = length(v); return l > 0.0 ? v / l : vec2(0.0); }
void main() {
  way = along(b - a); len = length(b - a); start = a;
  vec2 wayBefore = along(a - before), wayAfter = along(after - b);
  isEnd = vec2(before == a ? 1.0 : 0.0, after == b ? 1.0 : 0.0);
  firstCut = way + wayBefore; lastCut = way + wayAfter;
  paint = vec4(colour.rgb * colour.a, colour.a);
  vec2 corner = vec2(gl_VertexID & 1, gl_VertexID >> 1);
  float reach = radius + 1.0;
  vec2 at = a + way * mix(-reach, len + reach, corner.x) + vec2(-way.y, way.x) * mix(-reach, reach, corner.y);
  // Without a colour it is the gap between two lines
  gl_Position = colour.a > 0.0 && len > 0.0 ? vec4(at.x / size.x * 2.0 - 1.0, 1.0 - at.y / size.y * 2.0, 0.0, 1.0) : vec4(2.0, 2.0, 2.0, 1.0);
}`

const FRAGMENT = `#version 300 es
precision highp float;
uniform vec2 size; uniform float radius;
flat in vec2 start; flat in vec2 way; flat in float len; flat in vec4 paint;
flat in vec2 firstCut; flat in vec2 lastCut; flat in vec2 isEnd;
out vec4 result;
void main() {
  vec2 from = vec2(gl_FragCoord.x, size.y - gl_FragCoord.y) - start;
  // A line that turns back on itself has no line halfway
  if (isEnd.x == 0.0 && dot(firstCut, firstCut) > 1e-4 && dot(from, firstCut) < 0.0) discard;
  if (isEnd.y == 0.0 && dot(lastCut, lastCut) > 1e-4 && dot(from - way * len, lastCut) >= 0.0) discard;
  float x = dot(from, way), y = dot(from, vec2(-way.y, way.x));
  float strength = clamp(radius + 0.5 - length(vec2(x - clamp(x, 0.0, len), y)), 0.0, 1.0);
  // The ends of a line are straight
  if (isEnd.x == 1.0) strength *= clamp(x + 0.5, 0.0, 1.0);
  if (isEnd.y == 1.0) strength *= clamp(len - x + 0.5, 0.0, 1.0);
  result = paint * strength;
}`

/** Each arrow is a rectangle around it, and a pixel takes its strength from the line or from the triangle at the tip. */
const ARROW_VERTEX = `#version 300 es
in vec2 a; in vec2 b; in float head; in vec4 colour;
uniform vec2 size; uniform float radius;
flat out vec2 start; flat out vec2 way; flat out float len; flat out float tip; flat out vec4 paint;
void main() {
  len = length(b - a); way = len > 0.0 ? (b - a) / len : vec2(1.0, 0.0);
  start = a; tip = head; paint = vec4(colour.rgb * colour.a, colour.a);
  float reach = max(radius, abs(head)) + 1.0;
  vec2 corner = vec2(gl_VertexID & 1, gl_VertexID >> 1);
  vec2 at = a + way * mix(-reach, len + reach, corner.x) + vec2(-way.y, way.x) * mix(-reach, reach, corner.y);
  gl_Position = vec4(at.x / size.x * 2.0 - 1.0, 1.0 - at.y / size.y * 2.0, 0.0, 1.0);
}`

const ARROW_FRAGMENT = `#version 300 es
precision highp float;
uniform vec2 size; uniform float radius;
flat in vec2 start; flat in vec2 way; flat in float len; flat in float tip; flat in vec4 paint;
out vec4 result;
void main() {
  vec2 from = vec2(gl_FragCoord.x, size.y - gl_FragCoord.y) - start;
  float left = len - dot(from, way), away = abs(dot(from, vec2(-way.y, way.x)));
  float strength;
  if (tip < 0.0) strength = clamp(0.5 - tip - length(vec2(left, away)), 0.0, 1.0);
  else {
    strength = clamp(radius + 0.5 - away, 0.0, 1.0) * clamp(len - left + 0.5, 0.0, 1.0) * clamp(left - ${HEAD_OVERLAP.toFixed(2)} * tip + 0.5, 0.0, 1.0);
    float side = (${HEAD_WIDTH.toFixed(2)} * left - away) / ${Math.hypot(1, HEAD_WIDTH).toFixed(4)};
    if (tip > 0.0) strength = max(strength, clamp(min(side, tip - left) + 0.5, 0.0, 1.0));
  }
  result = paint * strength;
}`

/** Each point is a square around it, and a pixel takes its strength from its distance to the border of the sign. */
const POINT_VERTEX = `#version 300 es
in vec2 a; in vec2 about; in vec4 colour;
uniform vec2 size;
out vec2 from; flat out vec2 kind; flat out vec4 paint;
void main() {
  kind = about; paint = vec4(colour.rgb * colour.a, colour.a);
  vec2 corner = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0 - 1.0;
  float reach = ${SIGN_REACH} * about.x + 1.0;
  from = corner * reach / about.x;
  vec2 at = a + corner * reach;
  gl_Position = vec4(at.x / size.x * 2.0 - 1.0, 1.0 - at.y / size.y * 2.0, 0.0, 1.0);
}`

const POINT_FRAGMENT = `#version 300 es
precision highp float;
in vec2 from; flat in vec2 kind; flat in vec4 paint;
out vec4 result;
${SIGN_SHADER}
void main() { result = paint * clamp(insideSign(from, kind.y) * kind.x + 0.5, 0.0, 1.0); }`

/** `#rrggbb` or `#rrggbbaa` as four bytes in one number. `strength`: from 0 to 1, for something that is more transparent. */
function wordOf(colour: string, strength = 1): number {
  const [red, green, blue, alpha = 255] = [1, 3, 5, 7].slice(0, (colour.length - 1) / 2).map(at => parseInt(colour.slice(at, at + 2), 16))
  return (red | (green << 8) | (blue << 16) | (Math.round(alpha * strength) << 24)) >>> 0
}

/** Numbers that are sent to the graphics card. There is always room for `more` of them after `room(more)`. */
class Numbers {
  floats = new Float32Array(3 * 8192)
  words = new Uint32Array(this.floats.buffer)
  used = 0

  room(more: number) {
    if (this.used + more <= this.floats.length) return
    const old = this.floats
    this.floats = new Float32Array(2 * old.length)
    this.floats.set(old)
    this.words = new Uint32Array(this.floats.buffer)
  }
}

/** For each arrow: both ends, the length of the head and the colour. */
const ARROW_NUMBERS = 6
/** For each point: its place, its radius, its sign and its colour. */
const POINT_NUMBERS = 5

/** Collects things of which each has the same count of numbers. The ones of a frame are cut at the border of its cell. */
class ThingBuffer {
  readonly numbers = new Numbers()
  parts: { cell: Cell; first: number }[] = []
  protected colour = 0
  protected scale = 1
  protected left = 0
  protected top = 0
  readonly each: number

  constructor(each: number) { this.each = each }

  get count() { return this.numbers.used / this.each }

  clear() {
    this.numbers.used = 0
    this.parts = []
  }

  /** What follows has this colour. `left` and `top` are the place of the cell in the picture. */
  start(colour: string, scale: number, cell: Cell, left: number, top: number) {
    this.colour = wordOf(colour)
    this.scale = scale
    this.left = cell.x - left
    this.top = cell.y - top
    if (this.parts.at(-1)?.cell !== cell) this.parts.push({ cell, first: this.count })
  }
}

class PointBuffer extends ThingBuffer {
  constructor() { super(POINT_NUMBERS) }

  /** Takes points with this diameter. `colors` has four bytes for each. */
  taker(size: number, sign: Sign = 'circle', colors?: Uint8Array) {
    const { numbers, scale, left, top, colour } = this
    const [radius, kind] = [(scale * size) / 2, SIGNS.indexOf(sign)]
    // Another start than at a multiple of four bytes needs a copy
    const own = colors && new Uint32Array(colors.byteOffset % 4 === 0 ? colors.buffer : colors.slice().buffer, colors.byteOffset % 4 === 0 ? colors.byteOffset : 0, colors.length / 4)
    return (x: number, y: number, index: number) => {
      numbers.room(POINT_NUMBERS)
      const { floats, words, used: at } = numbers
      floats[at] = scale * x + left
      floats[at + 1] = scale * y + top
      floats[at + 2] = radius
      floats[at + 3] = kind
      words[at + 4] = own ? own[index] : colour
      numbers.used += POINT_NUMBERS
    }
  }
}

class ArrowBuffer extends ThingBuffer {
  constructor() { super(ARROW_NUMBERS) }

  readonly add = (fromX: number, fromY: number, toX: number, toY: number, head: number) => {
    const { numbers, scale, left, top } = this
    numbers.room(ARROW_NUMBERS)
    const { floats, words, used: at } = numbers
    floats[at] = scale * fromX + left
    floats[at + 1] = scale * fromY + top
    floats[at + 2] = scale * toX + left
    floats[at + 3] = scale * toY + top
    floats[at + 4] = scale * (head === DOT ? -1 : head)
    words[at + 5] = this.colour
    numbers.used += ARROW_NUMBERS
  }
}

/** Collects lines as points for the graphics card. */
class LineBuffer implements PathSink {
  readonly numbers = new Numbers()
  private first = 0
  private colour = 0
  private scale = 1
  private left = 0
  private top = 0

  /** How many points there are. */
  get count() { return this.numbers.used / NUMBERS }

  clear() {
    this.numbers.used = this.first = 0
  }

  /** The lines that follow have this colour. A point of the page lies at `scale * x + left`. */
  start(colour: string, scale: number, left: number, top: number, strength = 1) {
    this.end()
    this.colour = wordOf(colour, strength)
    this.scale = scale
    this.left = left
    this.top = top
  }

  private add(x: number, y: number, colour: number) {
    const { numbers } = this
    numbers.room(NUMBERS)
    const { floats, words, used: at } = numbers
    floats[at] = x
    floats[at + 1] = y
    words[at + 2] = colour
    numbers.used += NUMBERS
  }

  moveTo(x: number, y: number) {
    this.end()
    const [left, top] = [this.scale * x + this.left, this.scale * y + this.top]
    // Every segment looks at the points before and after it, so the ends are there twice
    this.add(left, top, 0)
    this.first = this.count
    this.add(left, top, this.colour)
  }

  lineTo(x: number, y: number) {
    this.add(this.scale * x + this.left, this.scale * y + this.top, this.colour)
  }

  /** Ends the last line. A closed one has its own other end before and after it. */
  end() {
    const last = this.count - 1
    if (this.first === 0 || last < this.first) return
    const { numbers: { floats: numbers, words }, first } = this
    const isSame = (a: number, b: number) => numbers[a * NUMBERS] === numbers[b * NUMBERS] && numbers[a * NUMBERS + 1] === numbers[b * NUMBERS + 1]
    words[last * NUMBERS + 2] = 0
    if (last - first > 2 && isSame(first, last)) {
      numbers.copyWithin((first - 1) * NUMBERS, (last - 1) * NUMBERS, (last - 1) * NUMBERS + 2)
      this.add(numbers[(first + 1) * NUMBERS], numbers[(first + 1) * NUMBERS + 1], 0)
    } else this.add(numbers[last * NUMBERS], numbers[last * NUMBERS + 1], 0)
    this.first = 0
  }
}

export interface LineLayer {
  canvas: HTMLCanvasElement
  buffer: LineBuffer
  /** The lines of bent grids, which have another width. */
  grids: LineBuffer
  arrows: ArrowBuffer
  points: PointBuffer
  /** Starts a picture of this size. */
  begin(width: number, height: number): void
  /** A free place for a frame, or null when there is no more room. */
  cell(width: number, height: number): Cell | null
  /** Draws the grids, all lines in the buffer, the arrows above them, and the points above both. */
  draw(width: number, arrowWidth: number, gridWidth: number): void
}

/** A program with the inputs of one instance in the bound buffer. Null, with a message, when the graphics card refuses it. */
function programOf(gl: WebGL2RenderingContext, vertex: string, fragment: string) {
  const program = gl.createProgram()
  for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]] as const) {
    const shader = gl.createShader(type)!
    gl.shaderSource(shader, source)
    gl.compileShader(shader)
    gl.attachShader(program, shader)
  }
  gl.linkProgram(program)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    console.error('Curves are drawn without WebGL:', gl.getProgramInfoLog(program))
    return null
  }
  const [size, radius] = [gl.getUniformLocation(program, 'size'), gl.getUniformLocation(program, 'radius')]
  const [buffer, inputs] = [gl.createBuffer(), gl.createVertexArray()]
  return {
    /** An input with so many numbers, or with a colour, that starts at a number of the instance. */
    input(name: string, count: number, stride: number, at: number, isColour = false) {
      gl.bindVertexArray(inputs)
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
      const place = gl.getAttribLocation(program, name)
      gl.enableVertexAttribArray(place)
      gl.vertexAttribPointer(place, count, isColour ? gl.UNSIGNED_BYTE : gl.FLOAT, isColour, 4 * stride, 4 * at)
      gl.vertexAttribDivisor(place, 1)
    },
    /** Points have no width. */
    use(canvas: HTMLCanvasElement, width: number | null, { floats, used }: Numbers) {
      gl.useProgram(program)
      gl.bindVertexArray(inputs)
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
      gl.uniform2f(size, canvas.width, canvas.height)
      if (width !== null) gl.uniform1f(radius, width / 2)
      gl.bufferData(gl.ARRAY_BUFFER, floats, gl.STREAM_DRAW, 0, used)
    },
  }
}

/** Programs that do the work of a graphics card on the processor. Chrome gives them also to who asks for none of them. */
const SOFTWARE = /swiftshader|llvmpipe|softpipe|basic render/i

function isSoftware(gl: WebGL2RenderingContext): boolean {
  const names = gl.getExtension('WEBGL_debug_renderer_info')
  return SOFTWARE.test(String(gl.getParameter(names ? names.UNMASKED_RENDERER_WEBGL : gl.RENDERER)))
}

function create(): LineLayer | null {
  const canvas = document.createElement('canvas')
  // When the processor has to do the work of the graphics card, strokes are six times as fast. The next picture can use the same lines
  const gl = canvas.getContext('webgl2', { preserveDrawingBuffer: true, antialias: false, depth: false, stencil: false, failIfMajorPerformanceCaveat: true })
  if (!gl) return null
  if (isSoftware(gl)) {
    gl.getExtension('WEBGL_lose_context')?.loseContext()
    return null
  }
  const [lineProgram, arrowProgram, pointProgram] = [programOf(gl, VERTEX, FRAGMENT), programOf(gl, ARROW_VERTEX, ARROW_FRAGMENT), programOf(gl, POINT_VERTEX, POINT_FRAGMENT)]
  if (!lineProgram || !arrowProgram || !pointProgram) return null
  ;['before', 'a', 'b', 'after'].forEach((name, point) => lineProgram.input(name, 2, NUMBERS, point * NUMBERS))
  lineProgram.input('colour', 4, NUMBERS, NUMBERS + 2, true)
  gl.enable(gl.BLEND)
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
  gl.clearColor(0, 0, 0, 0)
  const mostPixels = Math.min(8192, gl.getParameter(gl.MAX_TEXTURE_SIZE) as number)

  const [buffer, grids, arrows, points] = [new LineBuffer(), new LineBuffer(), new ArrowBuffer(), new PointBuffer()]
  type Input = readonly [name: string, count: number, at: number, isColour?: boolean]
  const ARROW_INPUTS: readonly Input[] = [['a', 2, 0], ['b', 2, 2], ['head', 1, 4], ['colour', 4, 5, true]]
  const POINT_INPUTS: readonly Input[] = [['a', 2, 0], ['about', 2, 2], ['colour', 4, 4, true]]

  function drawThings(program: NonNullable<typeof arrowProgram>, inputs: readonly Input[], width: number | null, { numbers, parts, count, each }: ThingBuffer) {
    if (count === 0) return
    program.use(canvas, width, numbers)
    gl!.enable(gl!.SCISSOR_TEST)
    parts.forEach(({ cell, first }, index) => {
      for (const [name, size, at, isColour] of inputs) program.input(name, size, each, first * each + at, isColour)
      gl!.scissor(cell.x, canvas.height - cell.y - cell.height, cell.width, cell.height)
      gl!.drawArraysInstanced(gl!.TRIANGLE_STRIP, 0, 4, (parts[index + 1]?.first ?? count) - first)
    })
    gl!.disable(gl!.SCISSOR_TEST)
  }

  let [mostHeight, left, top, rowHeight] = [0, 0, 0, 0]
  return {
    canvas, buffer, grids, arrows, points,
    begin(width, height) {
      buffer.clear()
      grids.clear()
      arrows.clear()
      points.clear()
      left = top = rowHeight = 0
      mostHeight = Math.min(mostPixels, MOST_HEIGHTS * height)
      if (canvas.width !== Math.min(mostPixels, width + GAP)) {
        canvas.width = Math.min(mostPixels, width + GAP)
        canvas.height = Math.min(mostHeight, height + GAP)
      }
    },
    cell(width, height) {
      if (width > canvas.width) return null
      if (left + width > canvas.width) {
        top += rowHeight + GAP
        left = rowHeight = 0
      }
      if (top + height > mostHeight) return null
      const cell = { x: left, y: top, width, height }
      left += width + GAP
      rowHeight = Math.max(rowHeight, height)
      return cell
    },
    draw(width, arrowWidth, gridWidth) {
      const needed = top + rowHeight
      if (canvas.height < needed) canvas.height = Math.min(mostHeight, Math.ceil(needed / GROWTH) * GROWTH)
      gl.viewport(0, 0, canvas.width, canvas.height)
      gl.clear(gl.COLOR_BUFFER_BIT)
      for (const [lines, wide] of [[grids, gridWidth], [buffer, width]] as const) {
        lines.end()
        if (lines.count < 4) continue
        lineProgram.use(canvas, wide, lines.numbers)
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, lines.count - 3)
      }
      drawThings(arrowProgram, ARROW_INPUTS, arrowWidth, arrows)
      drawThings(pointProgram, POINT_INPUTS, null, points)
    },
  }
}

/** One for the whole app, because a browser allows only about 16 WebGL canvases. Undefined until it is first needed. */
let layer: LineLayer | null | undefined

/** The layer, or null when curves must be strokes. */
export function lineLayer(): LineLayer | null {
  if (layer !== undefined) return layer
  layer = create()
  // The graphics card can restart, for example after an update of its driver. The next picture gets a new layer
  layer?.canvas.addEventListener('webglcontextlost', () => { layer = undefined }, { once: true })
  return layer
}
