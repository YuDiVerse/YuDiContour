import * as THREE from 'three'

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

/** The light comes from above the viewer's shoulder, and turns with the viewer. */
const LIGHT = `
const vec3 LIGHT = vec3(0.27, 0.53, 0.80);
/* dark is what is left of the colour on the side without light */
vec3 lit(vec3 colour, vec3 normal, vec3 toViewer, float dark, float shine) {
  vec3 n = normalize(normal);
  if (dot(n, toViewer) < 0.0) n = -n;
  float light = max(0.0, dot(n, LIGHT));
  float glance = pow(max(0.0, dot(n, normalize(LIGHT + toViewer))), 40.0);
  return colour * (dark + (1.05 - dark) * light) + shine * glance;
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
in vec4 colour; in vec3 cell;
out vec4 paint; out vec3 grid; out vec3 facing; out vec3 toViewer;
void main() {
  vec4 at = modelViewMatrix * vec4(position, 1.0);
  paint = colour; grid = cell;
  facing = normalMatrix * normal;
  toViewer = isFlat() ? vec3(0.0, 0.0, 1.0) : -at.xyz;
  gl_Position = projectionMatrix * at;
}`, `
uniform float ratio;
in vec4 paint; in vec3 grid; in vec3 facing; in vec3 toViewer;
void main() {
  /* Lines at whole numbers of the grid, one pixel wide */
  vec3 change = fwidth(grid);
  vec3 away = abs(fract(grid - 0.5) - 0.5) / max(change, vec3(1e-9));
  vec3 lines = 1.0 - clamp(away - 0.5 * ratio + 0.5, 0.0, 1.0);
  /* A part of the surface that lies in a plane of the grid is not a line, and lines near each other are only a shadow */
  float most = max(change.x, max(change.y, change.z));
  lines *= smoothstep(0.02, 0.1, change / max(most, 1e-9)) * (1.0 - smoothstep(0.1, 0.35, change));
  float line = max(lines.x, max(lines.y, lines.z));
  vec3 shaded = lit(paint.rgb, facing, normalize(toViewer), 0.5, 0.12);
  result = vec4(mix(shaded, shaded * 0.45, 0.7 * line), paint.a);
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
in vec4 colour; in float size;
out vec4 paint; out float pixels;
void main() {
  paint = colour;
  pixels = size * ratio;
  gl_PointSize = pixels + 1.0;
  gl_Position = placed((modelViewMatrix * vec4(position, 1.0)).xyz, 0.004);
}`, `
in vec4 paint; in float pixels;
void main() {
  vec2 from = (gl_PointCoord - 0.5) * (pixels + 1.0) / (0.5 * pixels);
  float away = length(from);
  float strength = clamp((1.0 - away) * 0.5 * pixels + 0.5, 0.0, 1.0);
  if (strength < 0.05) discard;
  /* Darker to the border, like a ball */
  result = vec4(paint.rgb * mix(1.0, 0.72, smoothstep(0.35, 1.0, away)), paint.a * strength);
}`] as const

/** A plane with a grid. Its corners are -1 and 1, and `start + size * corner` are its coordinates in steps of the grid. */
const FLOOR = [`
uniform vec2 start; uniform vec2 size;
out vec2 grid; out vec2 corner;
void main() {
  corner = position.xy;
  grid = start + size * position.xy;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`, `
uniform vec4 colour; uniform float weak; uniform float isEndless; uniform float ratio;
in vec2 grid; in vec2 corner;
/* The floor often fills the whole picture, so the change is only calculated once */
float lines(vec2 at, vec2 change) {
  vec2 line = clamp(0.5 * ratio + 0.5 - abs(fract(at - 0.5) - 0.5) / max(change, vec2(1e-9)), 0.0, 1.0);
  /* Far away the lines are nearer than pixels. There they are only a shadow */
  line = mix(line, min(vec2(1.0), change * ratio), smoothstep(0.15, 0.5, change));
  line *= 1.0 - smoothstep(0.5, 1.0, change);
  return max(line.x, line.y);
}
void main() {
  vec2 change = fwidth(grid);
  float strength = weak * lines(grid, change);
  if (isEndless > 0.0) strength = max(strength, lines(grid / 10.0, change / 10.0));
  strength *= mix(1.0, 1.0 - smoothstep(0.35, 1.0, length(corner)), isEndless);
  result = vec4(colour.rgb, colour.a * strength);
  if (result.a < 0.004) discard;
}`] as const

export const surfaceMaterial = make(...SURFACE)
/** The triangles are sorted, so none of them may hide the ones behind it. */
export const glassMaterial = make(...SURFACE, { transparent: true, depthWrite: false })
export const curveMaterial = make(...LINE, { uniforms: { width: { value: 2 } }, transparent: true })
export const thinLineMaterial = make(...LINE, { uniforms: { width: { value: 1.25 } }, transparent: true })
export const arrowMaterial = make(...ARROW, { transparent: true })
export const pointMaterial = make(...POINT, { transparent: true })
export const floorMaterial = make(...FLOOR, {
  uniforms: {
    start: { value: new THREE.Vector2() }, size: { value: new THREE.Vector2() }, colour: { value: new THREE.Vector4() },
    weak: { value: 1 }, isEndless: { value: 0 },
  },
  transparent: true, depthWrite: false,
})
