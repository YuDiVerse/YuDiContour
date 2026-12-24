import * as THREE from 'three'
import type { UpAxis } from '../core/board/space'

/**
 * The soft shadow under the surfaces. They are drawn once from below into a small picture, when they change. The
 * floor of the shadow blurs it, so turning the camera costs almost nothing.
 */

const SIZE = 256
/** Around the surfaces, as a part of their size. The blurred border needs room. */
const MARGIN = 0.3
/** Surfaces are on this layer beside the usual one. */
export const SURFACE_LAYER = 1

/** The nearer to the ground, the darker. */
const caster = new THREE.ShaderMaterial({
  glslVersion: THREE.GLSL3,
  side: THREE.DoubleSide,
  vertexShader: 'void main() { gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: 'out vec4 result; void main() { result = vec4(vec3(1.0 - 0.6 * gl_FragCoord.z), 1.0); }',
})

const VERTEX = `
out vec2 at;
void main() {
  at = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`

/** The small versions of the picture do most of the blurring, and the points around take away their corners. */
const FRAGMENT = `
uniform sampler2D picture; uniform vec4 colour;
in vec2 at; out vec4 result;
void main() {
  float sum = 0.0;
  for (int ring = 1; ring <= 2; ring++) {
    for (int step = 0; step < 8; step++) {
      float angle = 0.785398 * (float(step) + 0.5 * float(ring));
      sum += textureLod(picture, at + 0.035 * float(ring) * vec2(cos(angle), sin(angle)), 3.5).r;
    }
  }
  result = vec4(colour.rgb, colour.a * sum / 16.0);
  if (result.a < 0.004) discard;
}`

export class Shadow {
  readonly floor: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>
  private readonly target = new THREE.WebGLRenderTarget(SIZE, SIZE, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter })
  private readonly camera = new THREE.OrthographicCamera()
  private height = 0
  /** The surfaces have a size. */
  private isThere = false
  private up: UpAxis = 'z'

  constructor() {
    const material = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3, vertexShader: VERTEX, fragmentShader: FRAGMENT, side: THREE.DoubleSide, transparent: true, depthWrite: false,
      uniforms: { picture: { value: this.target.texture }, colour: { value: new THREE.Vector4() } },
    })
    this.floor = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), material)
    this.floor.matrixAutoUpdate = false
    this.floor.frustumCulled = false
    this.floor.visible = false
    this.camera.layers.set(SURFACE_LAYER)
  }

  /** Draws the shadow of these surfaces, which are in the scene. `colour` has red, green, blue and the strength from 0 to 1. */
  update(gl: THREE.WebGLRenderer, scene: THREE.Scene, surfaces: readonly THREE.Mesh[], up: UpAxis, colour: readonly [number, number, number, number]): void {
    const box = new THREE.Box3()
    for (const surface of surfaces) {
      surface.geometry.computeBoundingBox()
      box.union(surface.geometry.boundingBox!.clone().applyMatrix4(surface.matrix))
    }
    const size = box.getSize(new THREE.Vector3())
    const middle = box.getCenter(new THREE.Vector3())
    // Right, away and up, so that the picture is not mirrored
    const [first, second, third] = up === 'z' ? ['x', 'y', 'z'] as const : ['z', 'x', 'y'] as const
    const [width, depth] = [size[first], size[second]].map(length => length * (1 + 2 * MARGIN))
    this.isThere = !box.isEmpty() && width > 0 && depth > 0 && Number.isFinite(width * depth * size[third])
    if (!this.isThere) return
    this.up = up
    // A little below, where nothing cuts it
    this.height = box.min[third] - 0.01 * Math.max(width, depth)

    const axis = (name: 'x' | 'y' | 'z') => new THREE.Vector3(Number(name === 'x'), Number(name === 'y'), Number(name === 'z'))
    const [right, away, high] = [axis(first), axis(second), axis(third)]
    middle[third] = this.height
    this.floor.matrix.makeBasis(right.clone().multiplyScalar(width), away.clone().multiplyScalar(depth), high).setPosition(middle)
    this.floor.matrixWorldNeedsUpdate = true
    this.floor.material.uniforms.colour.value.set(...colour)

    // It looks up from the ground. Seen from there, left and right change places
    const { camera } = this
    const tall = size[third] + 0.02 * Math.max(width, depth)
    Object.assign(camera, { left: width / 2, right: -width / 2, top: depth / 2, bottom: -depth / 2, near: 0, far: tall })
    camera.up.copy(away)
    camera.position.copy(middle)
    camera.lookAt(middle.clone().add(high))
    camera.updateProjectionMatrix()

    const isScissored = gl.getScissorTest()
    const before = scene.overrideMaterial
    scene.overrideMaterial = caster
    gl.setRenderTarget(this.target)
    gl.setClearColor(0, 1)
    gl.clear()
    gl.render(scene, camera)
    gl.setRenderTarget(null)
    scene.overrideMaterial = before
    gl.setScissorTest(isScissored)
  }

  /** Before each picture. Nobody sees a shadow from below the ground. */
  lookFrom(position: readonly number[]): void {
    this.floor.visible = this.isThere && position[this.up === 'z' ? 2 : 1] > this.height
  }

  free(): void {
    this.floor.geometry.dispose()
    this.floor.material.dispose()
    this.target.dispose()
    this.floor.removeFromParent()
  }
}
