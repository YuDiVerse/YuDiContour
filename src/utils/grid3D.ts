import * as THREE from 'three'
import type { Point3D } from '../types'

/**
 * Create an infinite 3D grid with horizon effect
 * The grid fades out based on distance from camera, creating a horizon
 * @param maxSize Maximum visible size (grid extends beyond this but fades)
 * @param divisions Number of divisions
 * @param color Grid color (default: gray)
 * @param horizonDistance Distance at which grid starts fading (default: 50% of maxSize)
 * @returns Group object with custom material for horizon effect
 */
export function createGrid3D(
  maxSize: number = 100,
  divisions: number = 50,
  color: number = 0x888888,
  horizonDistance: number = maxSize * 0.5
): THREE.Group {
  // Create a very large grid (effectively infinite)
  // Use a size much larger than what we'll actually see
  const gridSize = maxSize * 10 // Much larger for infinite feel
  
  const group = new THREE.Group()
  
  // Create custom material with distance-based fading (horizon effect)
  // Fade based on distance from camera, not from origin
  const material = new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(color) },
      uHorizonDistance: { value: horizonDistance },
      uMaxDistance: { value: maxSize * 2 },
      uCameraPosition: { value: new THREE.Vector3(0, 0, 0) }, // Will be updated each frame
    },
    vertexShader: `
      varying vec3 vWorldPosition;
      void main() {
        vec4 worldPosition = modelMatrix * vec4(position, 1.0);
        vWorldPosition = worldPosition.xyz;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      uniform float uHorizonDistance;
      uniform float uMaxDistance;
      uniform vec3 uCameraPosition;
      varying vec3 vWorldPosition;
      
      void main() {
        // Calculate distance from camera in XZ plane (horizontal distance on ground)
        vec3 cameraToPoint = vWorldPosition - uCameraPosition;
        float horizontalDist = length(cameraToPoint.xz);
        
        // Calculate camera height above ground (Y coordinate)
        float cameraHeight = abs(uCameraPosition.y);
        
        // Adjust fade distances based on camera height
        // When camera is high, we need larger fade distances to only fade the true horizon
        float adjustedFadeStart = uHorizonDistance + cameraHeight * 0.5;
        float adjustedFadeEnd = uMaxDistance + cameraHeight * 1.5;
        
        float alpha = 1.0;
        
        // Only fade when we're far enough away (true horizon)
        if (horizontalDist > adjustedFadeStart) {
          // Smooth fade from fadeStart to fadeEnd
          // This creates a subtle horizon effect that only affects distant edges
          alpha = 1.0 - smoothstep(adjustedFadeStart, adjustedFadeEnd, horizontalDist);
        }
        
        // Make grid brighter and more visible
        gl_FragColor = vec4(uColor, alpha * 1.0);
      }
    `,
    transparent: true,
    side: THREE.DoubleSide,
  })
  
  // Create grid lines manually (since GridHelper doesn't support custom shaders)
  const step = gridSize / divisions
  const halfSize = gridSize / 2
  
  // Create geometry for grid lines
  const positions: number[] = []
  
  // Vertical lines (parallel to Z axis)
  for (let i = 0; i <= divisions; i++) {
    const x = -halfSize + i * step
    positions.push(x, 0, -halfSize, x, 0, halfSize)
  }
  
  // Horizontal lines (parallel to X axis)
  for (let i = 0; i <= divisions; i++) {
    const z = -halfSize + i * step
    positions.push(-halfSize, 0, z, halfSize, 0, z)
  }
  
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  
  const lines = new THREE.LineSegments(geometry, material)
  group.add(lines)
  
  // Store material reference for updating camera position
  ;(group as any).gridMaterial = material
  
  return group
}

/**
 * Update grid to follow camera position (makes it truly infinite)
 * @param grid Grid group created by createGrid3D
 * @param cameraPosition Current camera position
 */
export function updateGridPosition(
  grid: THREE.Group,
  cameraPosition: THREE.Vector3 | Point3D
): void {
  // Update grid position to follow camera in XZ plane (keep Y at 0)
  const pos = cameraPosition instanceof THREE.Vector3 
    ? cameraPosition 
    : new THREE.Vector3(cameraPosition[0], cameraPosition[1], cameraPosition[2])
  
  // Snap grid to camera position in XZ plane (makes it appear infinite)
  grid.position.x = Math.floor(pos.x / 10) * 10 // Snap to grid
  grid.position.z = Math.floor(pos.z / 10) * 10 // Snap to grid
  grid.position.y = 0 // Keep grid at ground level
  
  // Update camera position in shader for distance-based fading
  const material = (grid as any).gridMaterial as THREE.ShaderMaterial | undefined
  if (material && material.uniforms?.uCameraPosition) {
    material.uniforms.uCameraPosition.value.copy(pos)
  }
}

/**
 * Create 3D axes helper
 * @param length Length of each axis
 * @param colors Optional colors for X, Y, Z axes (default: red, green, blue)
 * @returns Group containing three axes
 */
export function createAxes3D(
  length: number = 5,
  colors?: { x?: number; y?: number; z?: number }
): THREE.Group {
  const group = new THREE.Group()
  
  // Default colors: X=red, Y=green, Z=blue
  const xColor = colors?.x ?? 0xff0000
  const yColor = colors?.y ?? 0x00ff00
  const zColor = colors?.z ?? 0x0000ff
  
  // Create axes using ArrowHelper
  // Note: linewidth is not supported in WebGL, so we skip it
  const xAxis = new THREE.ArrowHelper(
    new THREE.Vector3(1, 0, 0),
    new THREE.Vector3(0, 0, 0),
    length,
    xColor,
    length * 0.1,
    length * 0.05
  )
  
  const yAxis = new THREE.ArrowHelper(
    new THREE.Vector3(0, 1, 0),
    new THREE.Vector3(0, 0, 0),
    length,
    yColor,
    length * 0.1,
    length * 0.05
  )
  
  const zAxis = new THREE.ArrowHelper(
    new THREE.Vector3(0, 0, 1),
    new THREE.Vector3(0, 0, 0),
    length,
    zColor,
    length * 0.1,
    length * 0.05
  )
  
  group.add(xAxis)
  group.add(yAxis)
  group.add(zAxis)
  
  return group
}

