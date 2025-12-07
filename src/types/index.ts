/**
 * Coordinate system mode
 */
export type CoordinateMode = '2d' | '3d'

/**
 * Type guard to check if mode is 3D
 */
export function is3DMode(mode: CoordinateMode): mode is '3d' {
  return mode === '3d'
}

/**
 * Camera state for 3D mode
 */
export interface CameraState {
  /** Camera position in 3D world coordinates */
  position: Point3D
  /** Target point the camera is looking at */
  target: Point3D
  /** Up vector for camera orientation (default: [0, 1, 0]) */
  up: Point3D
  /** Field of view in degrees (for perspective camera) */
  fov: number
  /** Near clipping plane distance */
  near: number
  /** Far clipping plane distance */
  far: number
}

/**
 * Viewport state - represents the current view of the infinite coordinate system
 */
export interface ViewportState {
  /** X position in world coordinates */
  x: number
  /** Y position in world coordinates */
  y: number
  /** Zoom level (1.0 = normal, >1.0 = zoomed in, <1.0 = zoomed out) */
  zoom: number
  /** Grid step size for the background coordinate system */
  gridStep: number
  /** Current coordinate mode (2D or 3D) */
  mode?: CoordinateMode
  /** 3D camera state (only used in 3D mode) */
  camera3D?: CameraState
}

/**
 * 2D Point/Vector components
 */
export type Point2D = [number, number]

/**
 * 3D Point/Vector components
 */
export type Point3D = [number, number, number]

/**
 * Vector that can be 2D or 3D (type aliases for convenience)
 */
export type Vector2D = Point2D
export type Vector3D = Point3D

/**
 * Point that can be 2D or 3D depending on mode
 */
export type Point = Point2D | Point3D

/**
 * Type guard to check if point is 3D
 */
export function isPoint3D(point: Point): point is Point3D {
  return Array.isArray(point) && point.length === 3
}

/**
 * Type guard to check if vector has 3D points
 */
export function isVector3D(vector: Vector): boolean {
  return isPoint3D(vector.start) || isPoint3D(vector.end)
}

/**
 * Vector definition - represents a vector in a coordinate frame
 * Supports both 2D and 3D vectors based on frame mode
 * For 2D mode: start and end are Point2D
 * For 3D mode: start and end are Point3D
 */
export interface Vector {
  /** Unique identifier for the vector */
  id: string
  /** Start point of the vector (in frame coordinates) - 2D or 3D depending on frame mode */
  start: Point2D | Point3D
  /** End point of the vector (in frame coordinates) - 2D or 3D depending on frame mode */
  end: Point2D | Point3D
  /** Color of the vector (hex format, e.g., '#00ff00') */
  color: string
  /** Optional label for the vector */
  label?: string
}

/**
 * Function plot definition - represents a mathematical function to plot
 */
export interface FunctionPlot {
  /** Unique identifier for the function plot */
  id: string
  /** Function expression (string) - used when points are not provided */
  expression?: string
  /** Pre-computed points for the function plot - used when provided instead of expression */
  points?: Array<[number, number]>
  /** Minimum x value for evaluation range */
  xMin: number
  /** Maximum x value for evaluation range */
  xMax: number
  /** Color of the function plot (hex format, e.g., '#ff00ff') */
  color: string
  /** Number of points to sample for plotting (default: 1000) */
  numPoints?: number
}

/**
 * Parametric plot definition - represents a parametric curve where x and y (and optionally z) are functions of parameter t
 */
export interface ParametricPlot {
  /** Unique identifier for the parametric plot */
  id: string
  /** X-coordinate function of parameter t (string expression or callable marker) - empty for 3D curves using single function */
  xFunc: string
  /** Y-coordinate function of parameter t (string expression or callable marker) - empty for 3D curves using single function */
  yFunc: string
  /** Z-coordinate function of parameter t (string expression or callable marker) - only for 3D curves */
  zFunc?: string
  /** Whether this is a 3D parametric curve */
  is3D?: boolean
  /** Minimum parameter value */
  tMin: number
  /** Maximum parameter value */
  tMax: number
  /** Color of the parametric curve (hex format, e.g., '#ff00ff') */
  color: string
  /** Pre-computed points for the parametric curve - used when provided instead of expressions (2D: [x, y], 3D: [x, y, z]) */
  points?: Array<[number, number]> | Array<[number, number, number]>
  /** Number of points to sample for plotting */
  numPoints?: number
  /** Whether this plot uses progressive rendering */
  isProgressive?: boolean
  /** Cache key for point caching */
  cacheKey?: string
}

/**
 * Implicit plot definition - represents an implicit curve where f(x, y) = 0
 */
export interface ImplicitPlot {
  /** Unique identifier for the implicit plot */
  id: string
  /** Equation function of x and y (string expression or callable marker) */
  equation: string
  /** Minimum x value for search range */
  xMin: number
  /** Maximum x value for search range */
  xMax: number
  /** Minimum y value for search range */
  yMin: number
  /** Maximum y value for search range */
  yMax: number
  /** Color of the implicit curve (hex format, e.g., '#ff00ff') */
  color: string
  /** Pre-computed contour points for the implicit curve */
  points?: Array<[number, number]>
  /** Number of grid points used for contour finding */
  numPoints?: number
  /** Whether this plot uses progressive rendering */
  isProgressive?: boolean
  /** Cache key for point caching */
  cacheKey?: string
}

/**
 * Surface plot definition - represents a 3D surface where z = f(x, y)
 */
export interface SurfacePlot {
  /** Unique identifier for the surface plot */
  id: string
  /** Function expression f(x, y) that returns z (string expression or callable marker) */
  formula: string
  /** Minimum x value for domain */
  xMin: number
  /** Maximum x value for domain */
  xMax: number
  /** Minimum y value for domain */
  yMin: number
  /** Maximum y value for domain */
  yMax: number
  /** Color of the surface (hex format, e.g., '#3b82f6') */
  color: string
  /** Grid resolution (default: 50x50) */
  resolution?: number
  /** Pre-computed vertices for the surface mesh (optional, for caching) */
  vertices?: Point3D[][]
}

/**
 * Implicit surface 3D definition - represents a 3D implicit surface where f(x, y, z) = 0
 */
export interface ImplicitSurface3D {
  /** Unique identifier for the implicit surface */
  id: string
  /** Function expression f(x, y, z) that returns value (string expression or callable marker) */
  formula: string
  /** Minimum x value for domain */
  xMin: number
  /** Maximum x value for domain */
  xMax: number
  /** Minimum y value for domain */
  yMin: number
  /** Maximum y value for domain */
  yMax: number
  /** Minimum z value for domain */
  zMin: number
  /** Maximum z value for domain */
  zMax: number
  /** Color of the surface (hex format, e.g., '#3b82f6') */
  color?: string
  /** Grid resolution (default: 30x30x30) */
  resolution?: number
  /** Pre-computed vertices for the surface mesh (optional, for caching) */
  vertices?: Point3D[]
  /** Pre-computed faces (triangles) for the surface mesh (optional, for caching) */
  faces?: number[][]
}

/**
 * Rectangle bounds - defines the position and size of a frame viewport
 */
export interface FrameBounds {
  /** X position in background coordinate system */
  x: number
  /** Y position in background coordinate system */
  y: number
  /** Width of the frame */
  width: number
  /** Height of the frame */
  height: number
  /** Frame coordinate bounds (for nested frames with non-orthogonal base vectors) */
  frameCoords?: {
    minU: number
    maxU: number
    minV: number
    maxV: number
  }
}

/**
 * Determinant fill definition - represents a filled parallelogram (2x2) or parallelepiped (3x3) formed by matrix column vectors
 * The filled area/volume represents the absolute value of the determinant
 */
export interface DeterminantFill {
  /** Unique identifier for the determinant fill */
  id: string
  /** For 2x2: vector1 and vector2. For 3x3: vector1, vector2, vector3 */
  vector1: Point2D | Point3D
  /** Second column vector (in frame coordinates) */
  vector2: Point2D | Point3D
  /** Third column vector (only for 3x3 matrices) */
  vector3?: Point3D
  /** Matrix dimension: 2 for 2x2, 3 for 3x3 */
  dimension: 2 | 3
  /** Color of the fill (hex format, e.g., '#3b82f680' with alpha) */
  color: string
  /** Calculated determinant value */
  determinant?: number
}

/**
 * Formula label definition - represents a LaTeX formula to be rendered at a specific position
 */
export interface FormulaLabel {
  /** Unique identifier for the formula */
  id: string
  /** LaTeX string expression */
  formula: string
  /** Position in frame coordinate system - [x, y] for 2D or [x, y, z] for 3D */
  position: Point2D | Point3D
  /** Optional color string (default: text primary color) */
  color?: string
  /** Optional base font size in pixels (default: 16px, will be adjusted by zoom levels) */
  size?: number
}

/**
 * Frame type - determines how a frame is rendered and what properties it has
 */
export type FrameType = '2d' | '3d-viewport' | '3d'

/**
 * Coordinate frame - represents a viewport with its own coordinate system
 * Each frame is a rectangular region snapped to the background coordinate system
 * but has its own independent coordinate grid based on base vectors
 * Supports nested frames (Russian doll pattern)
 * Supports both 2D and 3D coordinate systems
 */
export interface CoordinateFrame {
  /** Unique identifier for the frame */
  id: string
  /** Frame type: '2d' (2D frame), '3d-viewport' (3D viewport on 2D grid), '3d' (3D frame inside viewport) */
  frameType?: FrameType
  /** Whether this frame is currently maximized to full-screen */
  isMaximized?: boolean
  /** Viewport state stored when frame is minimized (restored when minimized) */
  maximizedViewport?: ViewportState
  /** Origin position in parent coordinate system (background or parent frame, snapped to grid) */
  origin: Point2D
  /** Origin position in 3D (optional, defaults to [origin[0], origin[1], 0] in 2D mode) */
  origin3D?: Point3D
  /** Base i vector (default: [1, 0] - normalized) */
  baseI: Point2D
  /** Base j vector (default: [0, 1] - normalized) */
  baseJ: Point2D
  /** Base i vector in 3D mode (optional, used when mode is '3d', defaults to [baseI[0], baseI[1], 0]) */
  baseI3D?: Point3D
  /** Base j vector in 3D mode (optional, used when mode is '3d', defaults to [baseJ[0], baseJ[1], 0]) */
  baseJ3D?: Point3D
  /** Base k vector for 3D mode (optional, defaults to [0, 0, 1] in 2D mode) */
  baseK?: Point3D
  /** Bounds of the frame viewport (in parent coordinate system) */
  bounds: FrameBounds
  /** Frame's own viewport state (independent panning and zooming) */
  viewport: ViewportState
  /** Coordinate mode (2D or 3D) - can override workspace default mode */
  mode: CoordinateMode
  /** Vectors defined in this frame (via draw() calls) */
  vectors: Vector[]
  /** Function plots defined in this frame (via plot() calls) */
  functions: FunctionPlot[]
  /** Parametric plots defined in this frame (via plot_parametric() calls) */
  parametricPlots: ParametricPlot[]
  /** Implicit plots defined in this frame (via plot_implicit() calls) */
  implicitPlots: ImplicitPlot[]
  /** Surface plots defined in this frame (via plot_surface() calls) - 3D only */
  surfacePlots: SurfacePlot[]
  /** Implicit surfaces 3D defined in this frame (via plot_implicit_3d() calls) - 3D only */
  implicitSurfaces3D: ImplicitSurface3D[]
  /** Determinant fills defined in this frame (via fill_determinant() calls) */
  determinantFills: DeterminantFill[]
  /** Formula labels defined in this frame (via show_formula() and draw_matrix() calls) */
  formulas: FormulaLabel[]
  /** Python code for this frame */
  code: string
  /** Parameter slider values (t1, t2, t3, etc.) */
  parameters?: Record<string, number>
  /** ID of parent frame (null for top-level frames) */
  parentFrameId: string | null
  /** IDs of child frames (nested frames) */
  childFrameIds: string[]
}

/**
 * Complete workspace state - represents the entire application state
 */
export interface WorkspaceState {
  /** Current viewport state */
  viewport: ViewportState
  /** Array of all coordinate frames */
  frames: CoordinateFrame[]
  /** ID of currently selected frame (null if none selected) */
  selectedFrameId: string | null
  /** ID of currently maximized frame (null if none maximized) */
  maximizedFrameId?: string | null
  /** Default coordinate mode for new frames (2D or 3D) */
  defaultMode?: CoordinateMode
}

/**
 * Predefined function call - represents a call to a predefined Python function
 */
export interface PredefinedFunctionCall {
  /** Name of the function (e.g., 'draw', 'plot') */
  name: string
  /** Arguments passed to the function */
  args: unknown[]
  /** Frame ID where this function was called */
  frameId: string
}

/**
 * Python execution result
 */
export interface PythonExecutionResult {
  /** Whether execution was successful */
  success: boolean
  /** Output from execution (if any) */
  output?: string
  /** Error message (if execution failed) */
  error?: string
  /** Function calls captured during execution */
  functionCalls: PredefinedFunctionCall[]
}

