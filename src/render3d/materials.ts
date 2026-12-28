import * as THREE from 'three'
import { SIGN_REACH, SIGN_SHADER } from '../core/board/sign'

/**
 * How everything in space is painted. The shaders give the colours of the page unchanged, so `#ff0000`
 * is the same red here and on the board. Lines, arrow heads and points have their size in pixels, at
 * every distance: `pixel` is the size of one of them at the distance 1.
 *
 * Each material exists once, so the graphics card compiles it once.
 */

/** Written before each picture. All materials share them. */
export const PICTURE = {
  /** Units for a pixel of the page, at the distance 1 or, without perspective, everywhere. */
  pixel: { value: 1 },
  /** Pixels of the screen for one of the page. */
  ratio: { value: 1 },
  /** The width and height of the picture in pixels of the screen. */
  cell: { value: new THREE.Vector2() },
  /** The lines of equal height, and the light on the edges. Both come from the theme. */
  contour: { value: new THREE.Vector4() },
  rim: { value: new THREE.Vector4() },
}

/** Without perspective the last number of the matrix is 1. */
const COMMON = `
uniform float pixel; uniform float ratio;
bool isFlat() { return projectionMatrix[3][3] == 1.0; }
float unitAt(vec3 p) { return isFlat() ? pixel : -p.z * pixel; }
/* A little nearer than it is, so that a line on a surface lies above it */
vec4 placed(vec3 p, float nearer) {
  vec4 at = projectionMatrix * vec4(p, 1.0);
  vec4 front = projectionMatrix * vec4(isFlat() ? p + vec3(0.0, 0.0, nearer * pixel * 1000.0) : p * (1.0 - nearer), 1.0);
  at.z = front.z / front.w * at.w;
  return at;
}
/* Ends a line right in front of the camera, because nothing behind it has a width in pixels */
vec3 cut(vec3 p, vec3 other) {
  float near = projectionMatrix[3][2] / (projectionMatrix[2][2] - 1.0);
  return !isFlat() && p.z > -near && other.z < -near ? mix(p, other, (-near - p.z) / (other.z - p.z)) : p;
}
vec3 along(vec3 v) { float l = length(v); return l > 0.0 ? v / l : vec3(0.0); }
`

/** The light comes from the upper left, and turns with the viewer. A second one behind the things draws their edges. */
const LIGHT = `
const vec3 LIGHT = normalize(vec3(-0.42, 0.72, 0.62));
uniform vec4 rim;
/* dark is what is left of the colour on the side without light */
vec3 lit(vec3 colour, vec3 normal, vec3 toViewer, float dark, float shine) {
  vec3 n = normalize(normal);
  if (dot(n, toViewer) < 0.0) n = -n;
  float light = 0.5 + 0.5 * dot(n, LIGHT);
  float glance = max(0.0, dot(n, normalize(LIGHT + toViewer)));
  float edge = pow(1.0 - max(0.0, dot(n, toViewer)), 3.0);
  vec3 shaded = colour * (dark + (1.04 - dark) * light * light);
  return mix(shaded, rim.rgb, rim.a * edge * step(0.001, shine)) + shine * (0.35 * pow(glance, 9.0) + 0.65 * pow(glance, 60.0));
}
`

const make = (vertexShader: string, fragmentShader: string, parts: THREE.ShaderMaterialParameters = {}) => new THREE.ShaderMaterial({
  glslVersion: THREE.GLSL3,
  vertexShader: COMMON + vertexShader,
  fragmentShader: `out vec4 result;\n${LIGHT}${fragmentShader}`,
  side: THREE.DoubleSide,
  ...parts,
  uniforms: { ...PICTURE, ...parts.uniforms },
})

const SURFACE = [`
in vec4 colour; in float level;
out vec4 paint; out float height; out vec3 facing; out vec3 toViewer;
void main() {
  vec4 at = modelViewMatrix * vec4(position, 1.0);
  paint = colour; height = level;
  facing = normalMatrix * normal;
  toViewer = isFlat() ? vec3(0.0, 0.0, 1.0) : -at.xyz;
  gl_Position = projectionMatrix * at;
}`, `
uniform float ratio; uniform vec4 contour;
in vec4 paint; in float height; in vec3 facing; in vec3 toViewer;
void main() {
  /* Lines at whole numbers, and every fifth one is stronger, as on a map */
  float change = max(fwidth(height), 1e-9);
  float nearest = round(height);
  float isFifth = step(abs(nearest - 5.0 * round(nearest / 5.0)), 0.25);
  float away = abs(height - nearest) / change;
  float line = 1.0 - clamp(away - mix(0.45, 0.85, isFifth) * ratio + 0.5, 0.0, 1.0);
  /* Lines near each other are only a shadow */
  line *= 1.0 - smoothstep(0.16, 0.42, change / ratio);
  vec3 shaded = lit(paint.rgb, facing, normalize(toViewer), 0.42, 0.2);
  result = vec4(mix(shaded, contour.rgb, contour.a * mix(0.75, 1.6, isFifth) * line), paint.a);
}`] as const

const LINE = [`
in vec3 start; in vec3 end; in vec4 colour;
uniform float width;
out vec4 paint;
void main() {
  vec3 a = (modelViewMatrix * vec4(start, 1.0)).xyz, b = (modelViewMatrix * vec4(end, 1.0)).xyz;
  vec3 way = along(mat3(modelViewMatrix) * (end - start));
  vec3 side = along(cross(way, isFlat() ? vec3(0.0, 0.0, -1.0) : a));
  vec3 p = position.y < 0.5 ? cut(a, b) : cut(b, a);
  /* The ends reach half a width farther, which closes the corners of a curve */
  p += 0.5 * width * unitAt(p) * (side * position.x + way * (2.0 * position.y - 1.0) * 0.6);
  paint = colour;
  /* Without a colour it is the gap between two lines */
  gl_Position = colour.a > 0.0 ? placed(p, 0.002) : vec4(2.0, 2.0, 2.0, 1.0);
}`, `
in vec4 paint;
void main() { result = paint; }`] as const

/** `position` is the direction around the arrow and, as z, the place along it: 0 start, 1 end of the line, 2 head, 3 tip, 4 back of the head. */
const ARROW = [`
in vec3 start; in vec3 end; in vec4 colour; in float width;
out vec4 paint; out vec3 facing; out vec3 toViewer;
void main() {
  vec3 a = (modelViewMatrix * vec4(start, 1.0)).xyz, b = (modelViewMatrix * vec4(end, 1.0)).xyz;
  vec3 whole = mat3(modelViewMatrix) * (end - start);
  vec3 way = along(whole);
  vec3 first = along(cross(way, abs(way.z) < 0.9 ? vec3(0.0, 0.0, 1.0) : vec3(1.0, 0.0, 0.0)));
  vec3 round = first * position.x + cross(way, first) * position.y;
  float head = min((5.0 + 3.5 * width) * abs(unitAt(b)), 0.6 * length(whole));
  float place = position.z;
  vec3 p = place < 0.5 ? cut(a, b) : place > 2.5 && place < 3.5 ? b : b - way * head;
  float radius = place < 1.5 ? min(0.5 * width * unitAt(p), 0.3 * head) : place > 2.5 && place < 3.5 ? 0.0 : 0.36 * head;
  p += round * radius;
  paint = colour;
  facing = place < 1.5 ? round : place < 3.5 ? round + 0.36 * way : -way;
  toViewer = isFlat() ? vec3(0.0, 0.0, 1.0) : -p;
  gl_Position = placed(p, 0.003);
}`, `
in vec4 paint; in vec3 facing; in vec3 toViewer;
void main() { result = vec4(lit(paint.rgb, facing, normalize(toViewer), 0.72, 0.0), paint.a); }`] as const

const POINT = [`
in vec4 colour; in float size; in float sign_;
out vec4 paint; out float pixels; flat out float kind;
void main() {
  paint = colour; kind = sign_;
  pixels = size * ratio;
  gl_PointSize = pixels * (kind < 0.5 ? 1.0 : ${SIGN_REACH}) + 1.0;
  gl_Position = placed((modelViewMatrix * vec4(position, 1.0)).xyz, 0.004);
}`, `
in vec4 paint; in float pixels; flat in float kind;
${SIGN_SHADER}
void main() {
  if (kind > 0.5) {
    vec2 at = (gl_PointCoord - 0.5) * (${SIGN_REACH} * pixels + 1.0) / (0.5 * pixels);
    float part = clamp(insideSign(at, kind) * 0.5 * pixels + 0.5, 0.0, 1.0);
    if (part < 0.05) discard;
    result = vec4(paint.rgb, paint.a * part);
    return;
  }
  vec2 from = (gl_PointCoord - 0.5) * (pixels + 1.0) / (0.5 * pixels);
  float away = length(from);
  float strength = clamp((1.0 - away) * 0.5 * pixels + 0.5, 0.0, 1.0);
  if (strength < 0.05) discard;
  /* A ball in the light */
  vec3 normal = vec3(from.x, -from.y, sqrt(max(0.0, 1.0 - away * away)));
  float light = 0.5 + 0.5 * dot(normal, LIGHT);
  float glance = pow(max(0.0, dot(normal, normalize(LIGHT + vec3(0.0, 0.0, 1.0)))), 30.0);
  result = vec4(paint.rgb * (0.45 + 0.62 * light) + 0.35 * glance, paint.a * strength);
}`] as const

/**
 * A plane with a grid. Its corners are -1 and 1, and `start + size * corner` are its coordinates in steps of the grid. A round one
 * has circles and rays around its zero.
 */
const FLOOR = [`
uniform vec2 start; uniform vec2 size;
out vec2 grid; out vec2 corner;
void main() {
  corner = position.xy;
  grid = start + size * position.xy;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`, `
uniform vec4 colour; uniform float weak; uniform float isEndless; uniform float isRound; uniform float ratio;
in vec2 grid; in vec2 corner;
float strengthOfRays = 0.0;
/* The floor often fills the whole picture, so the change is only calculated once */
float lines(vec2 at, vec2 change) {
  vec2 line = clamp(0.5 * ratio + 0.5 - abs(fract(at - 0.5) - 0.5) / max(change, vec2(1e-9)), 0.0, 1.0);
  /* Far away the lines are nearer than pixels. There they are only a shadow */
  line = mix(line, min(vec2(1.0), change * ratio), smoothstep(0.15, 0.5, change));
  line *= 1.0 - smoothstep(0.5, 1.0, change);
  return max(line.x, line.y);
}
const float QUARTER = 1.5707963267948966;
/* Rays begin where their neighbours are far enough away, so there are few in the middle */
float rays(float angle, float change, float apart) {
  float line = lines(vec2(angle / apart, 0.5), vec2(change / apart, 0.0));
  return line * smoothstep(20.0, 30.0, apart / (change * ratio));
}
void main() {
  vec2 change = fwidth(grid);
  vec2 at = grid;
  if (isRound > 0.0) {
    /* The angle jumps after a turn, and its change must not */
    vec2 dx = dFdx(grid); vec2 dy = dFdy(grid);
    float r = max(length(grid), 1e-6);
    float turned = (abs(grid.x * dx.y - grid.y * dx.x) + abs(grid.x * dy.y - grid.y * dy.x)) / (r * r);
    float angle = atan(grid.y, grid.x);
    float all = lines(vec2(angle / QUARTER, 0.5), vec2(turned / QUARTER, 0.0));
    all = max(all, 0.7 * max(rays(angle, turned, QUARTER / 3.0), rays(angle, turned, QUARTER / 6.0)));
    at = vec2(r, 0.5);
    change = vec2((abs(dot(grid, dx)) + abs(dot(grid, dy))) / r, 0.0);
    strengthOfRays = all;
  }
  float strength = max(strengthOfRays, weak * lines(at, change));
  if (isEndless > 0.0) strength = max(strength, lines(isRound > 0.0 ? vec2(at.x / 10.0, 0.5) : at / 10.0, change / 10.0));
  strength *= mix(1.0, 1.0 - smoothstep(0.35, 1.0, length(corner)), isEndless);
  result = vec4(colour.rgb, colour.a * strength);
  if (result.a < 0.004) discard;
}`] as const

/**
 * A text as a piece of a sheet. One that turns to the viewer has its size in pixels, and without a turn it lies on whole ones.
 * One in a plane has the ways from its middle to its right and upper end.
 */
const TEXT = [`
in vec3 anchor; in vec2 offset; in vec2 half_; in vec2 turn; in float nearer; in vec3 right; in vec3 up_; in vec4 place;
uniform vec2 cell;
out vec2 at;
void main() {
  at = mix(place.xy, place.zw, vec2(0.5 + 0.5 * position.x, 0.5 - 0.5 * position.y));
  if (dot(right, right) > 0.0) {
    gl_Position = placed((modelViewMatrix * vec4(anchor + position.x * right + position.y * up_, 1.0)).xyz, 0.004);
    return;
  }
  vec4 there = placed((modelViewMatrix * vec4(anchor, 1.0)).xyz, isFlat() ? nearer / 1000.0 : nearer * pixel);
  vec2 middle = (0.5 + 0.5 * there.xy / there.w) * cell + offset * ratio;
  vec2 corner = position.xy * half_ * ratio;
  vec2 pixels = turn.y == 0.0
    ? floor(middle - half_ * ratio + 0.5) + half_ * ratio + corner
    : middle + vec2(corner.x * turn.x - corner.y * turn.y, corner.x * turn.y + corner.y * turn.x);
  gl_Position = vec4((2.0 * pixels / cell - 1.0) * there.w, there.z, there.w);
}`, `
uniform sampler2D sheet; uniform float least;
in vec2 at;
void main() {
  result = texture(sheet, at);
  if (result.a < least) discard;
}`] as const
const makeText = (least: number, parts: THREE.ShaderMaterialParameters) =>
  make(...TEXT, { ...parts, transparent: true, premultipliedAlpha: true, uniforms: { sheet: { value: null }, least: { value: least } } })
export const textMaterial = makeText(0.004, { depthWrite: false })
/** What a text hides: the glass behind it comes later. */
export const textCore = makeText(0.5, { colorWrite: false })
/** Once more after the glass, for the smooth border that lies on it. */
export const textAgain = makeText(0.004, { depthWrite: false })
/** The nearest glass, so that a text behind it is not painted again. */
export const glassCore = make(...SURFACE, { transparent: true, colorWrite: false })

export const surfaceMaterial = make(...SURFACE)
/** The triangles are sorted, so none of them may hide the ones behind it. */
export const glassMaterial = make(...SURFACE, { transparent: true, depthWrite: false })
export const curveMaterial = make(...LINE, { uniforms: { width: { value: 2 } }, transparent: true })
export const thinLineMaterial = make(...LINE, { uniforms: { width: { value: 1.25 } }, transparent: true })
export const arrowMaterial = make(...ARROW, { transparent: true })
export const pointMaterial = make(...POINT, { transparent: true })

/**
 * The pieces of a transparent curve or arrow lie over each other, and each layer would make it stronger. So the first material
 * finds the nearest piece, and the second one paints each pixel once: it leaves out those that have the number of the object.
 */
const once = (parts: readonly [string, string], more: THREE.ShaderMaterialParameters = {}) => ({
  depth: make(...parts, { ...more, transparent: true, colorWrite: false }),
  paint: make(...parts, { ...more, transparent: true, depthWrite: false, stencilWrite: true, stencilFunc: THREE.NotEqualStencilFunc, stencilZPass: THREE.ReplaceStencilOp }),
})
export const clearCurve = once(LINE, { uniforms: { width: { value: 2 } } })
export const clearArrow = once(ARROW)
/** One sees through a transparent point, so it hides nothing. */
export const clearPointMaterial = make(...POINT, { transparent: true, depthWrite: false })
export const floorMaterial = make(...FLOOR, {
  uniforms: {
    start: { value: new THREE.Vector2() }, size: { value: new THREE.Vector2() }, colour: { value: new THREE.Vector4() },
    weak: { value: 1 }, isEndless: { value: 0 }, isRound: { value: 0 },
  },
  transparent: true, depthWrite: false,
})
