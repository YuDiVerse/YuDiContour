import * as THREE from 'three'

/**
 * Create an infinite 3D grid with horizon effect
 * The grid fades out as it gets further from the origin, creating a horizon
 * @param maxSize Maximum visible size (grid extends beyond this but fades)
 * @param divisions Number of divisions
 * @param color Grid color (default: gray)
 * @param horizonDistance Distance at which grid starts fading (default: 50% of maxSize)
 * @returns GridHelper object with custom material for horizon effect
 */
export function createGrid3D(
  maxSize: number = 100,
  divisions: number = 50,
  color: number = 0x888888,
  horizonDistance: number = maxSize * 0.5
): THREE.Group {
  // Create a large grid (effectively infinite)
  // Use a size much larger than what we'll actually see
  const gridSize = maxSize * 2
  
  const group = new THREE.Group()
  
  // Create custom material with distance-based fading (horizon effect)
  const material = new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(color) },
      uHorizonDistance: { value: horizonDistance },
      uMaxDistance: { value: maxSize },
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
      varying vec3 vWorldPosition;
      
      void main() {
        // Calculate distance from origin in XZ plane (horizontal distance)
        float dist = length(vWorldPosition.xz);
        
        // Fade out as distance increases (horizon effect)
        float fadeStart = uHorizonDistance;
        float fadeEnd = uMaxDistance;
        float alpha = 1.0;
        
        if (dist > fadeStart) {
          // Smooth fade from fadeStart to fadeEnd
          alpha = 1.0 - smoothstep(fadeStart, fadeEnd, dist);
        }
        
        // Also fade based on vertical distance (Y) for better horizon effect
        float verticalDist = abs(vWorldPosition.y);
        float verticalFade = 1.0 - smoothstep(fadeStart * 0.5, fadeEnd * 0.5, verticalDist);
        alpha *= verticalFade;
        
        gl_FragColor = vec4(uColor, alpha * 0.5);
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
  
  return group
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

