import type { Point3D } from '../types'

/**
 * Evaluate a 3D implicit expression (function of x, y, z) that returns a value
 * Similar to evaluateImplicitExpression but uses 'x', 'y', and 'z' as variables
 */
function evaluateImplicit3DExpression(expression: string, x: number, y: number, z: number): number | null {
  // Replace 'x', 'y', and 'z' with actual values (use word boundaries to avoid matching in function names)
  let expr = expression.replace(/\bx\b/g, `(${x})`).replace(/\by\b/g, `(${y})`).replace(/\bz\b/g, `(${z})`)
  
  // Handle common math functions
  expr = expr.replace(/sin\(/g, 'Math.sin(')
  expr = expr.replace(/cos\(/g, 'Math.cos(')
  expr = expr.replace(/tan\(/g, 'Math.tan(')
  expr = expr.replace(/exp\(/g, 'Math.exp(')
  expr = expr.replace(/log\(/g, 'Math.log(')
  expr = expr.replace(/sqrt\(/g, 'Math.sqrt(')
  expr = expr.replace(/abs\(/g, 'Math.abs(')
  expr = expr.replace(/\*\*/g, '**') // Python's ** is same as JS
  
  // Handle numpy functions that might be used
  expr = expr.replace(/np\./g, 'Math.')
  expr = expr.replace(/numpy\./g, 'Math.')
  
  // Evaluate using Function constructor (safe for our use case)
  try {
    // eslint-disable-next-line no-new-func
    const result = new Function('return ' + expr)()
    if (typeof result === 'number' && !isNaN(result) && isFinite(result)) {
      return result
    }
    return null
  } catch (e) {
    return null
  }
}

/**
 * Linear interpolation to find zero-crossing point between two points
 */
function interpolateZero(p1: Point3D, p2: Point3D, v1: number, v2: number): Point3D {
  if (Math.abs(v1 - v2) < 1e-10) {
    return [(p1[0] + p2[0]) / 2, (p1[1] + p2[1]) / 2, (p1[2] + p2[2]) / 2]
  }
  const t = -v1 / (v2 - v1)
  return [
    p1[0] + t * (p2[0] - p1[0]),
    p1[1] + t * (p2[1] - p1[1]),
    p1[2] + t * (p2[2] - p1[2])
  ]
}

/**
 * Marching cubes lookup table for edge intersections
 * Each cube has 8 vertices, and we need to determine which edges intersect the surface
 * This is a simplified version - for production, use the full 256-case lookup table
 */
const EDGE_TABLE: number[] = [
  0x0, 0x109, 0x203, 0x30a, 0x406, 0x50f, 0x605, 0x70c,
  0x80c, 0x905, 0xa0f, 0xb06, 0xc0a, 0xd03, 0xe09, 0xf00,
  0x190, 0x99, 0x393, 0x29a, 0x596, 0x49f, 0x795, 0x69c,
  0x99c, 0x895, 0xb9f, 0xa96, 0xd9a, 0xc93, 0xf99, 0xe90,
  0x230, 0x339, 0x33, 0x13a, 0x636, 0x73f, 0x435, 0x53c,
  0xa3c, 0xb35, 0x83f, 0x936, 0xe3a, 0xf33, 0xc39, 0xd30,
  0x3a0, 0x2a9, 0x1a3, 0xaa, 0x7a6, 0x6af, 0x5a5, 0x4ac,
  0xbac, 0xaa5, 0x9af, 0x8a6, 0xfaa, 0xea3, 0xda9, 0xca0,
  0x460, 0x569, 0x463, 0x56a, 0x66, 0x16f, 0x265, 0x36c,
  0xc6c, 0xd65, 0xe6f, 0xf66, 0x86a, 0x963, 0xa69, 0xb60,
  0x5f0, 0x4f9, 0x7f3, 0x6fa, 0x1f6, 0xff, 0x3f5, 0x2fc,
  0xdfc, 0xcf5, 0xfff, 0xef6, 0x9fa, 0x8f3, 0xbf9, 0xaf0,
  0x650, 0x759, 0x653, 0x75a, 0x456, 0x55f, 0x255, 0x35c,
  0xe5c, 0xf55, 0xc5f, 0xd56, 0xa5a, 0xb53, 0x955, 0x850,
  0x7c0, 0x6c9, 0x5c3, 0x4ca, 0x3c6, 0x2cf, 0x1c5, 0xcc,
  0xfcc, 0xec5, 0xdcf, 0xcc6, 0xbca, 0xac3, 0x9c9, 0x8c0,
  0x8c0, 0x9c9, 0xac3, 0xbca, 0xcc6, 0xdcf, 0xec5, 0xfcc,
  0xcc, 0x1c5, 0x2cf, 0x3c6, 0x4ca, 0x5c3, 0x6c9, 0x7c0,
  0x950, 0x859, 0xb53, 0xa5a, 0xd56, 0xc5f, 0xf55, 0xe5c,
  0x55c, 0x455, 0x55f, 0x456, 0x75a, 0x653, 0x759, 0x650,
  0xaf0, 0xbf9, 0x8f3, 0x9fa, 0xef6, 0xfff, 0xcf5, 0xdfc,
  0x2fc, 0x3f5, 0xff, 0x1f6, 0x6fa, 0x7f3, 0x4f9, 0x5f0,
  0xb60, 0xa69, 0x963, 0x86a, 0xf66, 0xe6f, 0xd65, 0xc6c,
  0x36c, 0x265, 0x16f, 0x66, 0x56a, 0x463, 0x569, 0x460,
  0xca0, 0xda9, 0xea3, 0xfaa, 0x8a6, 0x9af, 0xaa5, 0xbac,
  0x4ac, 0x5a5, 0x6af, 0x7a6, 0xaa, 0x1a3, 0x2a9, 0x3a0,
  0xd30, 0xc39, 0xf33, 0xe3a, 0x936, 0x83f, 0xb35, 0xa3c,
  0x53c, 0x435, 0x73f, 0x636, 0x13a, 0x33, 0x339, 0x230,
  0xe90, 0xf99, 0xc93, 0xd9a, 0xa96, 0xb9f, 0x895, 0x99c,
  0x69c, 0x795, 0x49f, 0x596, 0x29a, 0x393, 0x99, 0x190,
  0xf00, 0xe09, 0xd03, 0xc0a, 0xb06, 0xa0f, 0x905, 0x80c,
  0x70c, 0x605, 0x50f, 0x406, 0x30a, 0x203, 0x109, 0x0
]

/**
 * Triangle table for marching cubes - maps cube configuration to triangle vertices
 * This is a simplified version - for production, use the full lookup table
 */
const TRIANGLE_TABLE: number[][] = [
  [], [0, 8, 3], [0, 1, 9], [1, 8, 3, 9, 8, 1],
  [1, 2, 10], [0, 8, 3, 1, 2, 10], [9, 2, 10, 0, 2, 9], [2, 8, 3, 2, 10, 8, 10, 9, 8],
  [3, 11, 2], [0, 11, 2, 8, 11, 0], [1, 9, 0, 2, 3, 11], [1, 11, 2, 1, 9, 11, 9, 8, 11],
  [3, 10, 1, 11, 10, 3], [0, 10, 1, 0, 8, 10, 8, 11, 10], [3, 9, 0, 3, 11, 9, 11, 10, 9], [9, 8, 10, 10, 8, 11],
  [4, 7, 8], [4, 3, 0, 4, 7, 3, 7, 11, 3], [0, 1, 9, 8, 4, 7], [4, 1, 9, 4, 7, 1, 7, 3, 1],
  [1, 2, 10, 8, 4, 7], [3, 4, 7, 3, 0, 4, 1, 2, 10], [9, 2, 10, 9, 0, 2, 8, 4, 7], [2, 10, 9, 2, 9, 7, 2, 7, 3, 7, 9, 4],
  [8, 4, 7, 3, 11, 2], [11, 4, 7, 11, 2, 4, 2, 0, 4], [9, 0, 1, 8, 4, 7, 2, 3, 11], [4, 7, 11, 9, 4, 11, 9, 11, 2, 9, 2, 1],
  [3, 10, 1, 3, 11, 10, 7, 8, 4], [1, 11, 10, 1, 4, 11, 1, 0, 4, 7, 11, 4], [4, 7, 8, 9, 0, 11, 9, 11, 10, 11, 0, 3],
  [4, 7, 11, 4, 11, 9, 9, 11, 10], [9, 5, 4], [9, 5, 4, 0, 8, 3], [0, 5, 4, 1, 5, 0], [8, 5, 4, 8, 3, 5, 3, 1, 5],
  [1, 2, 10, 9, 5, 4], [3, 0, 8, 1, 2, 10, 4, 9, 5], [5, 2, 10, 5, 4, 2, 4, 0, 2], [2, 10, 5, 3, 2, 5, 3, 5, 4, 3, 4, 8],
  [9, 5, 4, 2, 3, 11], [0, 11, 2, 0, 8, 11, 4, 9, 5], [0, 5, 4, 0, 1, 5, 2, 3, 11], [2, 1, 5, 2, 5, 8, 2, 8, 11, 4, 8, 5],
  [10, 3, 11, 10, 1, 3, 9, 5, 4], [4, 9, 5, 0, 8, 1, 8, 10, 1, 8, 11, 10], [5, 4, 0, 5, 0, 11, 5, 11, 10, 11, 0, 3],
  [5, 4, 8, 5, 8, 11, 11, 8, 3], [9, 7, 8, 9, 5, 7], [9, 3, 0, 9, 5, 3, 5, 7, 3], [0, 7, 8, 0, 1, 7, 1, 5, 7],
  [1, 7, 3, 1, 5, 7, 1, 3, 0], [9, 7, 8, 9, 5, 7, 10, 1, 2], [10, 1, 2, 9, 5, 0, 5, 3, 0, 5, 7, 3], [8, 0, 2, 8, 2, 5, 8, 5, 7, 10, 5, 2],
  [2, 10, 5, 2, 5, 3, 3, 5, 7], [7, 9, 5, 7, 8, 9, 3, 11, 2], [9, 5, 7, 9, 7, 2, 9, 2, 0, 2, 7, 11],
  [2, 3, 11, 0, 1, 8, 1, 7, 8, 1, 5, 7], [11, 2, 1, 11, 1, 7, 7, 1, 5], [9, 5, 8, 8, 5, 7, 10, 1, 3, 10, 3, 11],
  [5, 7, 0, 5, 0, 9, 7, 11, 0, 1, 0, 10, 11, 10, 0], [11, 10, 0, 11, 0, 3, 10, 5, 0, 8, 0, 7, 5, 7, 0],
  [11, 10, 5, 7, 11, 5], [10, 6, 5], [0, 8, 3, 5, 10, 6], [9, 0, 1, 5, 10, 6], [1, 8, 3, 1, 9, 8, 5, 10, 6],
  [1, 6, 5, 2, 6, 1], [1, 6, 5, 1, 2, 6, 3, 0, 8], [9, 6, 5, 9, 0, 6, 0, 2, 6], [5, 9, 8, 5, 8, 2, 5, 2, 6, 3, 2, 8],
  [2, 3, 11, 10, 6, 5], [11, 0, 8, 11, 2, 0, 10, 6, 5], [0, 1, 9, 2, 3, 11, 5, 10, 6], [5, 10, 6, 1, 9, 2, 9, 11, 2, 9, 8, 11],
  [6, 3, 11, 6, 5, 3, 5, 1, 3], [0, 8, 11, 0, 11, 5, 0, 5, 1, 5, 11, 6], [3, 11, 6, 0, 3, 6, 0, 6, 5, 0, 5, 9],
  [6, 5, 9, 6, 9, 11, 11, 9, 8], [5, 10, 6, 4, 7, 8], [4, 3, 0, 4, 7, 3, 6, 5, 10], [1, 9, 0, 5, 10, 6, 8, 4, 7],
  [10, 6, 5, 1, 9, 7, 1, 7, 3, 7, 9, 4], [6, 1, 2, 6, 5, 1, 4, 7, 8], [1, 2, 5, 5, 2, 6, 3, 0, 4, 3, 4, 7],
  [8, 4, 7, 9, 0, 5, 0, 6, 5, 0, 2, 6], [7, 3, 9, 7, 9, 4, 3, 2, 9, 5, 9, 6, 2, 6, 9],
  [3, 11, 2, 7, 8, 4, 10, 6, 5], [5, 10, 6, 4, 7, 2, 4, 2, 0, 2, 7, 11], [0, 1, 9, 4, 7, 8, 2, 3, 11, 5, 10, 6],
  [9, 2, 1, 9, 11, 2, 9, 4, 11, 7, 11, 4, 5, 10, 6], [8, 4, 7, 3, 11, 5, 3, 5, 1, 5, 11, 6], [5, 1, 11, 5, 11, 6, 1, 0, 11, 7, 11, 4, 0, 4, 11],
  [0, 5, 9, 0, 6, 5, 0, 3, 6, 11, 6, 3], [6, 5, 9, 6, 9, 11, 11, 9, 8], [5, 10, 6, 7, 8, 9, 7, 9, 1, 7, 1, 3],
  [9, 1, 0, 8, 3, 4, 7, 3, 8], [8, 9, 1, 8, 1, 0, 7, 3, 4], [9, 5, 10, 9, 10, 0, 9, 0, 3, 9, 3, 5, 7, 3, 10, 6, 5, 10],
  [7, 8, 0, 7, 0, 6, 7, 6, 5, 6, 0, 1], [7, 8, 0, 7, 0, 6, 7, 6, 5, 6, 0, 1], [7, 3, 0, 7, 0, 6, 7, 6, 5, 6, 0, 1]
]

/**
 * Extract implicit surface mesh using marching cubes algorithm
 * @param formula The implicit equation f(x, y, z) = 0 (string expression)
 * @param xMin Minimum x value
 * @param xMax Maximum x value
 * @param yMin Minimum y value
 * @param yMax Maximum y value
 * @param zMin Minimum z value
 * @param zMax Maximum z value
 * @param resolution Grid resolution per dimension (default: 20)
 * @returns Object with vertices and faces arrays
 */
export function extractImplicitSurface(
  formula: string,
  xMin: number,
  xMax: number,
  yMin: number,
  yMax: number,
  zMin: number,
  zMax: number,
  resolution: number = 20
): { vertices: Point3D[], faces: number[][] } {
  const dx = (xMax - xMin) / resolution
  const dy = (yMax - yMin) / resolution
  const dz = (zMax - zMin) / resolution
  
  const vertices: Point3D[] = []
  const faces: number[][] = []
  const vertexMap = new Map<string, number>() // Map edge key to vertex index
  
  // Evaluate function at grid points
  const grid: number[][][] = []
  for (let i = 0; i <= resolution; i++) {
    grid[i] = []
    const z = zMin + i * dz
    for (let j = 0; j <= resolution; j++) {
      grid[i][j] = []
      const y = yMin + j * dy
      for (let k = 0; k <= resolution; k++) {
        const x = xMin + k * dx
        const value = evaluateImplicit3DExpression(formula, x, y, z)
        grid[i][j][k] = value !== null ? value : Number.NaN
      }
    }
  }
  
  // Process each cube in the grid
  for (let i = 0; i < resolution; i++) {
    for (let j = 0; j < resolution; j++) {
      for (let k = 0; k < resolution; k++) {
        // Get cube corner values
        const values = [
          grid[i][j][k],           // 0: (x, y, z)
          grid[i][j][k + 1],       // 1: (x+dx, y, z)
          grid[i][j + 1][k + 1],  // 2: (x+dx, y+dy, z)
          grid[i][j + 1][k],      // 3: (x, y+dy, z)
          grid[i + 1][j][k],      // 4: (x, y, z+dz)
          grid[i + 1][j][k + 1],  // 5: (x+dx, y, z+dz)
          grid[i + 1][j + 1][k + 1], // 6: (x+dx, y+dy, z+dz)
          grid[i + 1][j + 1][k]   // 7: (x, y+dy, z+dz)
        ]
        
        // Skip if any corner is NaN
        if (values.some(v => !isFinite(v))) {
          continue
        }
        
        // Determine cube configuration (which corners are inside/outside)
        let cubeIndex = 0
        if (values[0] < 0) cubeIndex |= 1
        if (values[1] < 0) cubeIndex |= 2
        if (values[2] < 0) cubeIndex |= 4
        if (values[3] < 0) cubeIndex |= 8
        if (values[4] < 0) cubeIndex |= 16
        if (values[5] < 0) cubeIndex |= 32
        if (values[6] < 0) cubeIndex |= 64
        if (values[7] < 0) cubeIndex |= 128
        
        // Skip if cube is entirely inside or outside
        if (cubeIndex === 0 || cubeIndex === 255) {
          continue
        }
        
        // Get edge intersections
        const edgeFlags = EDGE_TABLE[cubeIndex]
        if (edgeFlags === 0) {
          continue
        }
        
        // Cube corner positions
        const x = xMin + k * dx
        const y = yMin + j * dy
        const z = zMin + i * dz
        
        const corners: Point3D[] = [
          [x, y, z],                    // 0
          [x + dx, y, z],               // 1
          [x + dx, y + dy, z],          // 2
          [x, y + dy, z],                // 3
          [x, y, z + dz],                // 4
          [x + dx, y, z + dz],           // 5
          [x + dx, y + dy, z + dz],      // 6
          [x, y + dy, z + dz]            // 7
        ]
        
        // Edge endpoints (12 edges of a cube)
        const edges: [Point3D, Point3D, number, number][] = [
          [corners[0], corners[1], 0, 1],  // Edge 0: 0-1
          [corners[1], corners[2], 1, 2],  // Edge 1: 1-2
          [corners[2], corners[3], 2, 3],  // Edge 2: 2-3
          [corners[3], corners[0], 3, 0],  // Edge 3: 3-0
          [corners[4], corners[5], 4, 5],  // Edge 4: 4-5
          [corners[5], corners[6], 5, 6],  // Edge 5: 5-6
          [corners[6], corners[7], 6, 7],  // Edge 6: 6-7
          [corners[7], corners[4], 7, 4],  // Edge 7: 7-4
          [corners[0], corners[4], 0, 4],  // Edge 8: 0-4
          [corners[1], corners[5], 1, 5],  // Edge 9: 1-5
          [corners[2], corners[6], 2, 6],  // Edge 10: 2-6
          [corners[3], corners[7], 3, 7]   // Edge 11: 3-7
        ]
        
        // Find intersection points on edges
        const edgeVertices: (number | null)[] = new Array(12).fill(null)
        for (let e = 0; e < 12; e++) {
          if (edgeFlags & (1 << e)) {
            const [p1, p2, idx1, idx2] = edges[e]
            const v1 = values[idx1]
            const v2 = values[idx2]
            
            // Check if edge intersects surface (sign change)
            if ((v1 < 0) !== (v2 < 0)) {
              const edgeKey = `${i},${j},${k},${e}`
              if (vertexMap.has(edgeKey)) {
                edgeVertices[e] = vertexMap.get(edgeKey)!
              } else {
                const intersection = interpolateZero(p1, p2, v1, v2)
                const vertexIndex = vertices.length
                vertices.push(intersection)
                edgeVertices[e] = vertexIndex
                vertexMap.set(edgeKey, vertexIndex)
              }
            }
          }
        }
        
        // Generate triangles using triangle table
        const triangles = TRIANGLE_TABLE[cubeIndex]
        if (triangles && triangles.length > 0) {
          for (let t = 0; t < triangles.length; t += 3) {
            const v0 = edgeVertices[triangles[t]]
            const v1 = edgeVertices[triangles[t + 1]]
            const v2 = edgeVertices[triangles[t + 2]]
            
            if (v0 !== null && v1 !== null && v2 !== null) {
              faces.push([v0, v1, v2])
            }
          }
        }
      }
    }
  }
  
  return { vertices, faces }
}

