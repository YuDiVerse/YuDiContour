// SurfacePlot type is used in the function signature
import type { FunctionImplementation } from './pythonFunctionRegistry'
import { validateColor } from './pythonValidation'
import type { Point3D } from '../types'

/**
 * Implementation of plot_surface_points(vertices, x_min, x_max, y_min, y_max, color?, resolution?) function
 * Used for callable functions that are evaluated in Python
 * vertices is a 2D array: [[[x, y, z], ...], ...] representing a grid of points
 */
export const plotSurfacePointsImplementation: FunctionImplementation = (
  args,
  _frameId,
  _storeVector,
  _storeFunction,
  _storeParametricPlot,
  _storeImplicitPlot,
  storeSurfacePlot,
  _storeDeterminantFill
) => {
  if (!storeSurfacePlot) {
    throw new Error('plot_surface_points() requires surface plot storage callback')
  }

  if (args.length < 5) {
    throw new Error('plot_surface_points() requires at least 5 arguments: vertices, x_min, x_max, y_min, y_max')
  }

  const verticesArg = args[0]
  const xMinArg = args[1]
  const xMaxArg = args[2]
  const yMinArg = args[3]
  const yMaxArg = args[4]
  const colorArg = args.length > 5 ? args[5] : undefined
  const resolutionArg = args.length > 6 ? args[6] : undefined

  // Validate vertices - should be a 2D array of [x, y, z] points
  // Pyodide may pass this as a Pyodide list/array object, so we need to convert it
  let verticesArray: unknown[]
  if (Array.isArray(verticesArg)) {
    verticesArray = verticesArg
  } else if (verticesArg && typeof verticesArg === 'object') {
    // Try to convert Pyodide list/array to JavaScript array
    const obj = verticesArg as any
    if (typeof obj.toJs === 'function') {
      verticesArray = obj.toJs()
    } else if (typeof obj.tolist === 'function') {
      verticesArray = obj.tolist()
    } else if (Array.from && typeof obj[Symbol.iterator] === 'function') {
      verticesArray = Array.from(obj)
    } else {
      throw new Error('plot_surface_points() vertices must be an array or array-like object')
    }
  } else {
    throw new Error('plot_surface_points() vertices must be an array')
  }

  // Convert to Point3D[][]
  const vertices: Point3D[][] = []
  for (const row of verticesArray) {
    let rowArray: unknown[]
    if (Array.isArray(row)) {
      rowArray = row
    } else if (row && typeof row === 'object') {
      const rowObj = row as any
      if (typeof rowObj.toJs === 'function') {
        rowArray = rowObj.toJs()
      } else if (typeof rowObj.tolist === 'function') {
        rowArray = rowObj.tolist()
      } else if (Array.from && typeof rowObj[Symbol.iterator] === 'function') {
        rowArray = Array.from(rowObj)
      } else {
        throw new Error('plot_surface_points() each row must be an array')
      }
    } else {
      throw new Error('plot_surface_points() each row must be an array')
    }

    const pointRow: Point3D[] = []
    for (const point of rowArray) {
      let pointArray: unknown[]
      if (Array.isArray(point)) {
        pointArray = point
      } else if (point && typeof point === 'object') {
        const pointObj = point as any
        if (typeof pointObj.toJs === 'function') {
          pointArray = pointObj.toJs()
        } else if (typeof pointObj.tolist === 'function') {
          pointArray = pointObj.tolist()
        } else if (Array.from && typeof pointObj[Symbol.iterator] === 'function') {
          pointArray = Array.from(pointObj)
        } else {
          const length = pointObj.length
          if (typeof length === 'number' && length === 3) {
            pointArray = [pointObj[0], pointObj[1], pointObj[2]]
          } else {
            throw new Error('plot_surface_points() each point must be a [x, y, z] triple')
          }
        }
      } else {
        throw new Error('plot_surface_points() each point must be a [x, y, z] triple')
      }

      if (!Array.isArray(pointArray) || pointArray.length !== 3) {
        throw new Error('plot_surface_points() each point must be a [x, y, z] triple')
      }
      const x = typeof pointArray[0] === 'number' ? pointArray[0] : parseFloat(String(pointArray[0]))
      const y = typeof pointArray[1] === 'number' ? pointArray[1] : parseFloat(String(pointArray[1]))
      const z = typeof pointArray[2] === 'number' ? pointArray[2] : parseFloat(String(pointArray[2]))
      if (isNaN(x) || isNaN(y) || isNaN(z)) {
        continue // Skip invalid points
      }
      pointRow.push([x, y, z])
    }
    if (pointRow.length > 0) {
      vertices.push(pointRow)
    }
  }

  if (vertices.length === 0) {
    throw new Error('plot_surface_points() must have at least one valid row of vertices')
  }

  // Validate bounds
  const xMin = typeof xMinArg === 'number' ? xMinArg : parseFloat(String(xMinArg))
  const xMax = typeof xMaxArg === 'number' ? xMaxArg : parseFloat(String(xMaxArg))
  const yMin = typeof yMinArg === 'number' ? yMinArg : parseFloat(String(yMinArg))
  const yMax = typeof yMaxArg === 'number' ? yMaxArg : parseFloat(String(yMaxArg))

  if (isNaN(xMin) || isNaN(xMax) || isNaN(yMin) || isNaN(yMax)) {
    throw new Error('plot_surface_points() x_min, x_max, y_min, and y_max must be numbers')
  }

  if (xMin >= xMax) {
    throw new Error('plot_surface_points() x_min must be less than x_max')
  }
  if (yMin >= yMax) {
    throw new Error('plot_surface_points() y_min must be less than y_max')
  }

  // Validate resolution (optional, use vertices array size if not provided)
  let resolution = resolutionArg !== undefined 
    ? (typeof resolutionArg === 'number' ? Math.floor(resolutionArg) : parseInt(String(resolutionArg)))
    : vertices.length

  if (isNaN(resolution) || resolution < 2) {
    resolution = vertices.length
  }

  // Validate color (optional, default '#3b82f6')
  const color = colorArg !== undefined ? validateColor(colorArg) : '#3b82f6'

  // Store surface plot with pre-computed vertices
  storeSurfacePlot({
    formula: '', // Empty for pre-evaluated vertices
    xMin,
    xMax,
    yMin,
    yMax,
    color,
    resolution,
    vertices, // Store pre-computed vertices
  })
}

