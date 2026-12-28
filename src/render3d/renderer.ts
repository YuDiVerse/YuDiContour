import * as THREE from 'three'
import type { ShownCoordinates } from '../core/board/coordinates'
import type { Draft } from '../core/board/draft'
import { pointCount, type Scene } from '../core/board/scene'
import { isKept, movedOf } from '../core/board/moved'
import type { Camera, Frame } from '../core/board/schema'
import { cameraFor, longestOf, upVector, viewOf, type SpaceFrame, type UpAxis } from '../core/board/space'
import { compose, type Affine } from '../core/math/affine'
import type { Camera as SpaceCamera } from '../core/math/camera'
import type { AngleUnit } from '../core/math/ticks'
import { dot, length, scale, subtract, type Vec3 } from '../core/math/vec'
import type { Colours } from '../render2d/colours'
import { roundRadius, spaceGridOf, type SpaceGrid } from './bent'
import { draftObjects } from './draftObjects'
import { PICTURE } from './materials'
import type { PlacedText } from '../render2d/texts'
import { bytesOf, floorObject, frameObjects, free, Glass, ORDER, place, sceneObjects, segments, setFloor, type Area } from './objects'
import { Shadow, SURFACE_LAYER } from './shadow'
import { SpaceTexts } from './texts'

/**
 * One WebGL canvas for the pictures of all 3D frames, because a browser allows only about 16 of them.
 * It is never in the page. Each frame has a cell there, and the board canvas copies its picture from the
 * cell. So frames can lie on each other, and a picture that did not change is only copied again.
 */

/** A 3D frame of the board that is visible. All sizes are whole pixels of the screen. */
/** The numbers of the axes, which `render2d/paint.ts` writes. */
export { spaceGridOf } from './bent'
export { labelsInSpace } from './labels'

export interface WantedPicture {
  root: Frame
  /** The root and the frames inside it. */
  frames: readonly SpaceFrame[]
  /** The whole frame. */
  size: { width: number; height: number }
  /** The part of it that is visible. */
  part: { left: number; top: number; width: number; height: number }
  /** What the user is drawing in this space. */
  draft: Draft | null
  /** Those with a point in this space. */
  texts: readonly PlacedText[]
  /** The colour behind the space, for the background of texts. */
  ground: string
}

export interface PictureSettings {
  /** All of the board. */
  frames: readonly Frame[]
  scenes: Readonly<Record<string, Scene>>
  /** In which coordinates the scene of a frame was calculated. Null for straight axes. */
  coordinatesOf: (frame: Frame) => ShownCoordinates | null
  angles: AngleUnit
  selectedId: string | null
  colours: Colours
  up: UpAxis
  pixelRatio: number
  /** Nothing moves, so every text has to be sharp. */
  isStill: boolean
  /** Only what the code drew, without axes and a floor. */
  isBare?: boolean
}

/** Where the picture of a frame is on the canvas. It is smaller than the part of the frame when the graphics card has no room for all pixels. */
export interface PictureCell { x: number; y: number; width: number; height: number }

/** The objects for one result of the code, or for the look of one frame. */
interface Part { key: readonly unknown[]; toWorld: Affine<Vec3>; objects: THREE.Object3D[]; glass: Area[] }

/** Everything of one root on the graphics card. */
interface Space {
  scene: THREE.Scene
  /** By the id of the frame: what is large, single things that the pointer can move, curves that change with the view, and the frame itself. */
  drawn: Map<string, Part>
  things: Map<string, Part>
  /** What an animation of the space leaves where it is. */
  kept: Map<string, Part>
  graphs: Map<string, Part>
  looks: Map<string, Part>
  glass: { areas: readonly Area[]; sorted: Glass } | null
  endless: { colours: Colours; floor: ReturnType<typeof floorObject>; axes: THREE.Object3D[]; turns: THREE.Object3D[] } | null
  draft: { of: Draft; objects: THREE.Object3D[] } | null
  shadow: { of: Shadow; key: readonly unknown[] } | null
  texts: SpaceTexts | null
  /** What the last picture showed. The same again needs no drawing. */
  last: readonly unknown[]
}

const GAP = 2
/** Another size takes time and empties the canvas, so it changes in steps. But every pixel costs time in each picture. */
const SIZE_STEP = 64
/** The canvas gets smaller when less than this part of it is used, for example after a large frame is gone. */
const LEAST_USED = 0.5
/** The lines of the floor are at least this many pixels apart, as on the board. */
const NEAREST_LINES = 8
/** The floor and the axes go this many times farther than the camera is away. */
const FLOOR_REACH = 5
const AXIS_REACH = 60

const isSame = (a: readonly unknown[], b: readonly unknown[]) => a.length === b.length && a.every((one, index) => Object.is(one, b[index]))
const numbersOf = ({ origin, basis }: Affine<Vec3>) => [...origin, ...basis.flat()]

function removeAll(objects: readonly THREE.Object3D[]) {
  objects.forEach(free)
}

const NOWHERE: Affine<Vec3> = { origin: [0, 0, 0], basis: [[1, 0, 0], [0, 1, 0], [0, 0, 1]] }
const TURN_STEPS = 144

/** The line on which one reads an angle, at the distance 1. */
function turn(colour: string, turns: number, at: (angle: number) => Vec3): THREE.Object3D {
  const angle = (step: number) => (step / TURN_STEPS) * turns * 2 * Math.PI
  return segments(Array.from({ length: TURN_STEPS }, (_, step) => ({ from: at(angle(step)), to: at(angle(step + 1)), colour: `${colour}90` })), NOWHERE)
}

const NOTHING: Scene = []
type SceneParts = readonly [large: Scene, things: Scene, graphs: Scene]
const scenesInParts = new WeakMap<Scene, SceneParts>()
/** So many points of one object take longer than a part of a picture. */
const LARGE = 1000

/**
 * After a zoom the curves of functions are other ones, and while the pointer moves an arrow that is another one in every picture.
 * A large surface beside them must not be made again for that.
 */
function partsOf(scene: Scene): SceneParts {
  let parts = scenesInParts.get(scene)
  if (!parts) {
    const isGraph = (object: Scene[number]) => object.type === 'curve' && object.source !== 'drawn'
    const isLarge = (object: Scene[number]) => !isGraph(object) && (object.type === 'mesh' || pointCount(object) > LARGE)
    parts = [scene.filter(isLarge), scene.filter(object => !isLarge(object) && !isGraph(object)), scene.filter(isGraph)]
    scenesInParts.set(scene, parts)
  }
  return parts
}

const withoutKept = new WeakMap<Scene, Scene>()
/** The same list for the same scene, because its parts are found by it. */
function movingOf(scene: Scene): Scene {
  let moving = withoutKept.get(scene)
  if (!moving) withoutKept.set(scene, moving = scene.filter(object => !isKept(object)))
  return moving
}

const lookOf = (frame: Frame, { scenes, coordinatesOf, angles }: Pick<PictureSettings, 'scenes' | 'coordinatesOf' | 'angles'>): SpaceGrid =>
  spaceGridOf(coordinatesOf(frame), scenes[frame.id]?.find(object => object.type === 'grid'), angles)

export class SpaceRenderer {
  readonly canvas = document.createElement('canvas')
  private readonly gl: THREE.WebGLRenderer
  private readonly spaces = new Map<string, Space>()
  private readonly mostPixels: number
  private readonly perspective = new THREE.PerspectiveCamera()
  private readonly flat = new THREE.OrthographicCamera()
  private frames: readonly Frame[] = []

  /**
   * Throws when the browser has no WebGL. `onChange` is called when the graphics card stops, and when it works again. Then
   * another renderer is needed: after a real restart, a browser does not give everything back to this one.
   */
  constructor(onChange: (isWorking: boolean) => void) {
    const settings = { alpha: true, stencil: true, preserveDrawingBuffer: true, powerPreference: 'high-performance' } as const
    const context = this.canvas.getContext('webgl2', { ...settings, antialias: true, failIfMajorPerformanceCaveat: true })
      // The processor does the work of the graphics card. Smooth borders would take too long
      ?? this.canvas.getContext('webgl2', { ...settings, antialias: false })
    if (!context) throw new Error('There is no WebGL')
    this.gl = new THREE.WebGLRenderer({ canvas: this.canvas, context })
    this.gl.setPixelRatio(1)
    this.gl.autoClear = false
    this.mostPixels = Math.min(8192, context.getParameter(context.MAX_TEXTURE_SIZE) as number, context.getParameter(context.MAX_RENDERBUFFER_SIZE) as number)
    // Three.js itself allows the restart
    this.canvas.addEventListener('webglcontextlost', () => onChange(false))
    this.canvas.addEventListener('webglcontextrestored', () => onChange(true))
  }

  /** Frees everything. The renderer must not be used after this. */
  end() {
    for (const space of this.spaces.values()) this.release(space)
    this.spaces.clear()
    this.gl.dispose()
  }

  private forgetPictures() {
    for (const space of this.spaces.values()) space.last = []
  }

  /** Frees everything of frames that are gone or have become 2D. */
  private clean(frames: readonly Frame[]) {
    if (frames === this.frames) return
    this.frames = frames
    const roots = new Set(frames.filter(({ mode }) => mode === '3d').map(({ id }) => id))
    for (const [id, space] of this.spaces) {
      if (roots.has(id)) continue
      this.release(space)
      this.spaces.delete(id)
    }
  }

  private release({ drawn, things, kept, graphs, looks, glass, endless, draft, shadow, texts }: Space) {
    for (const { objects } of [...drawn.values(), ...things.values(), ...kept.values(), ...graphs.values(), ...looks.values()]) removeAll(objects)
    if (glass) this.freeGlass(glass.sorted)
    texts?.free()
    if (endless) removeAll([endless.floor, ...endless.axes, ...endless.turns])
    if (draft) removeAll(draft.objects)
    shadow?.of.free()
  }

  private freeGlass({ object, core }: Glass) {
    free(object)
    free(core)
  }

  /** Draws the pictures that changed, and tells where they all are. */
  draw(wanted: readonly WantedPicture[], settings: PictureSettings): Map<string, PictureCell> {
    this.clean(settings.frames)
    // Another picture can lie over the place of a frame that is not shown now, so it is drawn again when it comes back
    const shown = new Set(wanted.map(({ root }) => root.id))
    for (const [id, space] of this.spaces) if (!shown.has(id)) space.last = []
    const cells = this.arrange(wanted)
    wanted.forEach((one, index) => this.drawPicture(one, cells[index], settings))
    return new Map(wanted.map(({ root }, index) => [root.id, cells[index]]))
  }

  /** Gives every picture a place. When there are too many pixels for the graphics card, all pictures get smaller. */
  private arrange(wanted: readonly WantedPicture[]): PictureCell[] {
    const area = wanted.reduce((sum, { part }) => sum + part.width * part.height, 0)
    for (let shrink = 1; ; shrink /= 2) {
      let [left, top, rowHeight, right] = [0, 0, 0, 0]
      const widest = Math.max(this.canvas.width, 1.1 * shrink * Math.sqrt(area), ...wanted.map(({ part }) => Math.ceil(part.width * shrink)))
      const cells = wanted.map(({ part }) => {
        const [width, height] = [Math.ceil(part.width * shrink), Math.ceil(part.height * shrink)]
        if (left > 0 && left + width > widest) [left, top, rowHeight] = [0, top + rowHeight + GAP, 0]
        const cell = { x: left, y: top, width, height }
        left += width + GAP
        right = Math.max(right, left)
        rowHeight = Math.max(rowHeight, height)
        return cell
      })
      const bottom = top + rowHeight
      if ((right - GAP > this.mostPixels || bottom > this.mostPixels) && shrink > 1 / 64) continue
      const stepped = (needed: number) => Math.min(this.mostPixels, Math.ceil(Math.max(1, needed) / SIZE_STEP) * SIZE_STEP)
      const { width: oldWidth, height: oldHeight } = this.canvas
      let [width, height] = [stepped(right - GAP), stepped(bottom)]
      if (width * height >= LEAST_USED * oldWidth * oldHeight) [width, height] = [Math.max(width, oldWidth), Math.max(height, oldHeight)]
      if (width !== oldWidth || height !== oldHeight) {
        this.gl.setSize(width, height, false)
        this.forgetPictures()
      }
      return cells
    }
  }

  private spaceFor(id: string): Space {
    let space = this.spaces.get(id)
    if (!space) {
      space = { scene: new THREE.Scene(), drawn: new Map(), things: new Map(), kept: new Map(), graphs: new Map(), looks: new Map(), glass: null, endless: null, draft: null, shadow: null, texts: null, last: [] }
      this.spaces.set(id, space)
    }
    return space
  }

  /** Makes the objects again whose reason changed, and nothing else. True when there was one. */
  private update(space: Space, frames: readonly SpaceFrame[], { scenes, selectedId, colours, up, isBare = false, ...settings }: PictureSettings, draft: Draft | null): boolean {
    let isChanged = false
    const ids = new Set(frames.map(({ frame }) => frame.id))
    const renew = (parts: Map<string, Part>, id: string, key: readonly unknown[], toWorld: Affine<Vec3>, make: () => Pick<Part, 'objects' | 'glass'>) => {
      const old = parts.get(id)
      if (old && isSame(old.key, key)) return
      if (old) removeAll(old.objects)
      const part = { key, toWorld, ...make() }
      if (part.objects.length > 0) space.scene.add(...part.objects)
      parts.set(id, part)
      isChanged = true
    }
    for (const parts of [space.drawn, space.things, space.kept, space.graphs, space.looks]) {
      for (const [id, { objects }] of parts) {
        if (ids.has(id)) continue
        removeAll(objects)
        parts.delete(id)
        isChanged = true
      }
    }
    const levels = new Map<SpaceFrame, number>()
    for (const one of frames) {
      const { frame: { id, gridStep }, parent, toWorld } = one
      const level = parent ? levels.get(parent)! + 1 : 0
      levels.set(one, level)
      const lies = numbersOf(toWorld)
      // A surface takes long. The pictures for the list of boards have other colours, but most of them are not in it
      const heights = scenes[id]?.some(object => object.type === 'mesh' && object.color === undefined) ? colours.heights.join() : ''
      const scene = scenes[id] ?? NOTHING
      const keeps = one.still !== null && scene.some(isKept)
      const [large, things, graphs] = partsOf(keeps ? movingOf(scene) : scene)
      const kept = keeps ? scene.filter(isKept) : NOTHING
      renew(space.drawn, id, [heights, ...lies, ...large], toWorld, () => sceneObjects(large, toWorld, colours))
      renew(space.things, id, [...lies, ...things], toWorld, () => sceneObjects(things, toWorld, colours))
      renew(space.kept, id, [heights, ...numbersOf(one.still ?? toWorld), ...kept], one.still ?? toWorld, () => sceneObjects(kept, one.still ?? toWorld, colours))
      renew(space.graphs, id, [...lies, ...graphs], toWorld, () => sceneObjects(graphs, toWorld, colours))
      const look = lookOf(one.frame, { scenes, ...settings })
      const kind = look.kind === 'lines' ? look.grid : look.kind
      renew(space.looks, id, [colours, gridStep, id === selectedId, level, isBare, kind, one.frame.showsBasis, ...lies], toWorld, () =>
        ({ objects: isBare ? [] : frameObjects(one, colours, level, id === selectedId, look), glass: [] }))
    }

    const areas = frames.flatMap(({ frame }) => [space.drawn, space.things, space.kept].flatMap(parts => parts.get(frame.id)!.glass))
    if (!isSame(space.glass?.areas ?? [], areas)) {
      if (space.glass) this.freeGlass(space.glass.sorted)
      space.glass = areas.length > 0 ? { areas, sorted: new Glass(areas) } : null
      if (space.glass) space.scene.add(space.glass.sorted.object, space.glass.sorted.core)
      isChanged = true
    }

    if (space.endless?.colours !== colours) {
      if (space.endless) removeAll([space.endless.floor, ...space.endless.axes, ...space.endless.turns])
      const axes = [colours.baseI, colours.baseJ, colours.baseK].map(colour => segments([{ from: [-1, 0, 0], to: [1, 0, 0], colour: `${colour}90` }], NOWHERE))
      const turns = [turn(colours.baseJ, 1, angle => [Math.cos(angle), Math.sin(angle), 0]), turn(colours.baseK, 0.5, angle => [Math.sin(angle), 0, Math.cos(angle)])]
      space.endless = { colours, floor: floorObject(colours.grid), axes, turns }
      space.scene.add(space.endless.floor, ...axes, ...turns)
      isChanged = true
    }

    if (space.draft?.of !== (draft ?? undefined)) {
      if (space.draft) removeAll(space.draft.objects)
      space.draft = draft && { of: draft, objects: draftObjects(draft, frames, colours) }
      if (space.draft && space.draft.objects.length > 0) space.scene.add(...space.draft.objects)
      isChanged = true
    }
    return this.updateShadow(space, up, colours) || isChanged
  }

  /** Under everything that is opaque. True when it is another one now. */
  private updateShadow(space: Space, up: UpAxis, colours: Colours): boolean {
    const surfaces = [...space.drawn.values(), ...space.things.values(), ...space.kept.values()].flatMap(({ objects }) => objects)
      .filter((object): object is THREE.Mesh => object instanceof THREE.Mesh && object.layers.isEnabled(SURFACE_LAYER))
    if (surfaces.length === 0 && !space.shadow) return false
    const key = [up, colours.shadow, ...surfaces]
    if (space.shadow && isSame(space.shadow.key, key)) return false
    if (!space.shadow) {
      const shadow = new Shadow()
      shadow.floor.renderOrder = ORDER.shadow
      space.scene.add(shadow.floor)
      space.shadow = { of: shadow, key }
    }
    space.shadow.key = key
    const [red, green, blue, alpha] = bytesOf(colours.shadow).map(value => value / 255)
    space.shadow.of.update(this.gl, space.scene, surfaces, up, [red, green, blue, alpha])
    return true
  }

  /** True when they are other ones now, or somewhere else. */
  private updateTexts(space: Space, texts: readonly PlacedText[], back: Vec3, colours: Pick<Colours, 'text' | 'panel' | 'border'>, { pixelRatio, isStill }: PictureSettings): boolean {
    if (texts.length === 0) {
      if (!space.texts) return false
      space.texts.free()
      space.texts = null
      return true
    }
    if (!space.texts) {
      space.texts = new SpaceTexts()
      space.scene.add(...space.texts.objects)
    }
    return space.texts.update(texts, back, colours, { pixelRatio, isStill, hasGlass: space.glass !== null })
  }

  private drawPicture({ root, frames, size, part, draft, texts, ground }: WantedPicture, cell: PictureCell, settings: PictureSettings) {
    const { up, pixelRatio } = settings
    const space = this.spaceFor(root.id)
    const camera = cameraFor(root.camera, up, size)
    const areOther = this.update(space, frames, settings, draft)
    const isChanged = this.updateTexts(space, texts, camera.axes[2], { ...settings.colours, panel: ground }, settings) || areOther
    if (space.glass) space.glass.sorted.core.visible = space.texts !== null
    const { camera: { position, target, isOrthographic } } = root
    const now = [
      ...position, ...target, isOrthographic, up, pixelRatio, size.width, size.height, part.left, part.top, part.width, part.height,
      cell.x, cell.y, cell.width, cell.height, root.gridStep, ...(movedOf(root)?.basis.flat() ?? []),
    ]
    if (!isChanged && isSame(space.last, now)) return
    space.last = now

    this.placeEndless(space, root, camera, up, pixelRatio, settings.isBare ? null : lookOf(root, settings))
    space.shadow?.of.lookFrom(position)
    space.glass?.sorted.sort(camera.axes[2])

    const pixels = Math.tan((viewOf(root.camera).fov * Math.PI) / 360) * 2 / size.height
    PICTURE.pixel.value = pixelRatio * pixels * (isOrthographic ? length(subtract(position as Vec3, target as Vec3)) : 1)
    PICTURE.ratio.value = (pixelRatio * cell.height) / part.height
    PICTURE.cell.value.set(cell.width, cell.height)
    const colour = (name: 'contour' | 'rim') => bytesOf(settings.colours[name]).map(value => value / 255) as [number, number, number, number]
    PICTURE.contour.value.set(...colour('contour'))
    PICTURE.rim.value.set(...colour('rim'))
    // Three.js counts from the bottom
    const bottom = this.canvas.height - cell.y - cell.height
    this.gl.setScissorTest(true)
    this.gl.setScissor(cell.x, bottom, cell.width, cell.height)
    this.gl.setViewport(cell.x, bottom, cell.width, cell.height)
    // Three.js starts with black, also after a loss, and changes that only while it draws the first picture
    this.gl.setClearColor(0, 0)
    this.gl.clear()
    this.gl.render(space.scene, this.threeCamera(root.camera, up, size, part))
  }

  private threeCamera(camera: Camera, up: UpAxis, size: WantedPicture['size'], part: WantedPicture['part']): THREE.Camera {
    const { position, target, fov, near, far } = viewOf(camera)
    const half = Math.tan((fov * Math.PI) / 360) * length(subtract(position, target))
    const one = camera.isOrthographic ? this.flat : this.perspective
    if (one instanceof THREE.PerspectiveCamera) Object.assign(one, { fov, aspect: size.width / size.height })
    else Object.assign(one, { left: (-half * size.width) / size.height, right: (half * size.width) / size.height, top: half, bottom: -half })
    Object.assign(one, { near, far })
    one.up.set(...upVector(up))
    one.position.set(...position)
    one.lookAt(...target)
    one.setViewOffset(size.width, size.height, part.left, part.top, part.width, part.height)
    return one
  }

  /** The axes and the floor of the root have no end. They are moved to the part that the camera sees. */
  private placeEndless(space: Space, root: Frame, camera: SpaceCamera, up: UpAxis, pixelRatio: number, look: SpaceGrid | null) {
    const { floor, axes, turns } = space.endless!
    const isRound = look?.kind === 'round'
    const isShown = look?.kind === 'straight' || isRound
    const target = root.camera.target as Vec3
    const away = length(subtract(root.camera.position as Vec3, target))
    const [still, moved] = [{ origin: [0, 0, 0], basis: root.basis as Vec3[] } satisfies Affine<Vec3>, movedOf(root)]
    const toWorld: Affine<Vec3> = moved ? compose(still, moved) : still
    const { basis } = toWorld
    /** The place along a base vector that is nearest to the target. */
    const nearest = (vector: Vec3) => dot(target, vector) / dot(vector, vector)

    axes.forEach((axis, index) => {
      const vector = basis[index]
      const far = (AXIS_REACH * away) / length(vector)
      // Around the third axis only the line of θ = 0 is an axis
      const from = isRound && index === 0 ? 0 : nearest(vector) - far
      const half = (nearest(vector) + far - from) / 2
      axis.visible = isShown && length(vector) > 0 && !(isRound && index === 1) && half > 0
      if (axis.visible) place(axis, { origin: scale(vector, from + half), basis: [scale(vector, half), [0, 0, 0], [0, 0, 0]] }, axis.renderOrder)
    })
    turns.forEach((line, index) => {
      line.visible = isRound && (index === 0 || look.hasTop) && length(basis[0]) > 0
      if (!line.visible) return
      const radius = roundRadius(away / length(basis[0]), root.gridStep)
      place(line, { origin: [0, 0, 0], basis: basis.map(vector => scale(vector, radius)) as [Vec3, Vec3, Vec3] }, line.renderOrder)
    })

    // The floor is the plane of the two axes that do not go up, or the one in which θ turns
    const [first, second] = up === 'z' || isRound ? [0, 1] : [0, 2]
    const [i, j] = [basis[first], basis[second]]
    const pixels = (camera.pixelsAt(target) / pixelRatio) * Math.min(length(i), length(j))
    const { gridStep } = root
    floor.visible = isShown && pixels > 0 && Number.isFinite(pixels) && longestOf(toWorld) > 0
    if (!floor.visible) return
    const finest = NEAREST_LINES / pixels / gridStep
    const step = gridStep * 10 ** Math.ceil(Math.log10(finest) - 1e-9)
    const along = (vector: Vec3, axis: number): Vec3 => [0, 1, 2].map(one => (one === axis ? (FLOOR_REACH * away) / length(vector) : 0)) as Vec3
    // Where the target is above the floor. For skewed base vectors this is only near it, which is enough
    const center = [0, 1, 2].map(axis => (axis === first ? nearest(i) : axis === second ? nearest(j) : 0)) as Vec3
    setFloor(floor, {
      toWorld, center, u: along(i, first), v: along(j, second), step, isRound,
      endless: { weak: Math.min(1, Math.max(0, Math.log10((step * pixels) / NEAREST_LINES))) },
    })
  }
}
