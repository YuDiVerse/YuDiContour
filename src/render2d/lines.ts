import type { PathSink } from '../core/math/clip'

/**
 * Draws curves with WebGL, which takes about a tenth of the time of `stroke` for the same picture.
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

/** Collects lines as points for the graphics card. */
class LineBuffer implements PathSink {
  numbers = new Float32Array(3 * 8192)
  bytes = new Uint32Array(this.numbers.buffer)
  /** How many points there are. */
  count = 0
  private first = 0
  private colour = 0
  private scale = 1
  private left = 0
  private top = 0

  clear() {
    this.count = this.first = 0
  }

  /** The lines that follow have this colour, `#rrggbb` or `#rrggbbaa`. A point of the page lies at `scale * x + left`. */
  start(colour: string, scale: number, left: number, top: number) {
    const [red, green, blue, alpha = 255] = [1, 3, 5, 7].slice(0, (colour.length - 1) / 2).map(at => parseInt(colour.slice(at, at + 2), 16))
    this.colour = (red | (green << 8) | (blue << 16) | (alpha << 24)) >>> 0
    this.scale = scale
    this.left = left
    this.top = top
  }

  private add(x: number, y: number, colour: number) {
    if ((this.count + 2) * NUMBERS > this.numbers.length) {
      const old = this.numbers
      this.numbers = new Float32Array(2 * old.length)
      this.numbers.set(old)
      this.bytes = new Uint32Array(this.numbers.buffer)
    }
    const at = this.count++ * NUMBERS
    this.numbers[at] = x
    this.numbers[at + 1] = y
    this.bytes[at + 2] = colour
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
    const { numbers, first } = this
    const isSame = (a: number, b: number) => numbers[a * NUMBERS] === numbers[b * NUMBERS] && numbers[a * NUMBERS + 1] === numbers[b * NUMBERS + 1]
    this.bytes[last * NUMBERS + 2] = 0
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
  /** Starts a picture of this size. */
  begin(width: number, height: number): void
  /** A free place for a frame, or null when there is no more room. */
  cell(width: number, height: number): Cell | null
  /** Draws all lines in the buffer. */
  draw(halfWidth: number): void
}

function create(): LineLayer | null {
  const canvas = document.createElement('canvas')
  // When the processor has to do the work of the graphics card, strokes are faster
  const gl = canvas.getContext('webgl2', { antialias: false, depth: false, stencil: false, failIfMajorPerformanceCaveat: true })
  if (!gl) return null
  const program = gl.createProgram()
  for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]] as const) {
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
  gl.useProgram(program)
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
  const stride = 4 * NUMBERS
  const attribute = (name: string, point: number, isColour = false) => {
    const place = gl.getAttribLocation(program, name)
    gl.enableVertexAttribArray(place)
    if (isColour) gl.vertexAttribPointer(place, 4, gl.UNSIGNED_BYTE, true, stride, point * stride + 8)
    else gl.vertexAttribPointer(place, 2, gl.FLOAT, false, stride, point * stride)
    gl.vertexAttribDivisor(place, 1)
  }
  ;['before', 'a', 'b', 'after'].forEach((name, point) => attribute(name, point))
  attribute('colour', 1, true)
  gl.enable(gl.BLEND)
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
  gl.clearColor(0, 0, 0, 0)
  const [size, radius] = [gl.getUniformLocation(program, 'size'), gl.getUniformLocation(program, 'radius')]
  const mostPixels = Math.min(8192, gl.getParameter(gl.MAX_TEXTURE_SIZE) as number)

  const buffer = new LineBuffer()
  let [mostHeight, left, top, rowHeight] = [0, 0, 0, 0]
  return {
    canvas, buffer,
    begin(width, height) {
      buffer.clear()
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
    draw(halfWidth) {
      buffer.end()
      const needed = top + rowHeight
      if (canvas.height < needed) canvas.height = Math.min(mostHeight, Math.ceil(needed / GROWTH) * GROWTH)
      gl.viewport(0, 0, canvas.width, canvas.height)
      gl.clear(gl.COLOR_BUFFER_BIT)
      gl.uniform2f(size, canvas.width, canvas.height)
      gl.uniform1f(radius, halfWidth)
      gl.bufferData(gl.ARRAY_BUFFER, buffer.numbers, gl.STREAM_DRAW, 0, buffer.count * NUMBERS)
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, Math.max(0, buffer.count - 3))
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
