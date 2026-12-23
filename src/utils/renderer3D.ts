import * as THREE from 'three'
import type { CameraState } from '../types'

/** Screen pixels per CSS pixel, at most 2 to limit the work */
export const getPixelRatio = () => Math.min(window.devicePixelRatio, 2)

/**
 * Create a WebGL renderer for 3D rendering
 * @param canvas HTML canvas element
 * @returns Configured WebGL renderer
 */
export function createRenderer3D(canvas: HTMLCanvasElement): THREE.WebGLRenderer {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: true,
  })
  
  // Set pixel ratio for high DPI displays
  renderer.setPixelRatio(getPixelRatio())
  
  // Enable shadow maps (for future use)
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFShadowMap
  
  // Set clear color (transparent background)
  renderer.setClearColor(0x000000, 0)
  
  return renderer
}

/**
 * Create a 3D scene
 * @returns New 3D scene
 */
export function createScene3D(): THREE.Scene {
  const scene = new THREE.Scene()
  
  // Set up basic lighting
  // Ambient light for overall illumination
  const ambientLight = new THREE.AmbientLight(0xffffff, 0.6)
  scene.add(ambientLight)
  
  // Directional light for shadows and depth
  const directionalLight = new THREE.DirectionalLight(0xffffff, 0.8)
  directionalLight.position.set(5, 10, 5)
  directionalLight.castShadow = true
  scene.add(directionalLight)
  
  return scene
}

/**
 * Create a perspective camera for 3D rendering
 * @param fov Field of view in degrees
 * @param aspect Aspect ratio (width / height)
 * @param near Near clipping plane
 * @param far Far clipping plane
 * @returns Configured perspective camera
 */
export function createCamera3D(
  fov: number = 75,
  aspect: number = 1,
  near: number = 0.1,
  far: number = 1000
): THREE.PerspectiveCamera {
  return new THREE.PerspectiveCamera(fov, aspect, near, far)
}

/**
 * Create an orthographic camera for 3D rendering
 * @param left Left plane
 * @param right Right plane
 * @param top Top plane
 * @param bottom Bottom plane
 * @param near Near clipping plane
 * @param far Far clipping plane
 * @returns Configured orthographic camera
 */
export function createOrthographicCamera3D(
  left: number,
  right: number,
  top: number,
  bottom: number,
  near: number = 0.1,
  far: number = 1000
): THREE.OrthographicCamera {
  return new THREE.OrthographicCamera(left, right, top, bottom, near, far)
}

/**
 * Update camera from CameraState
 * @param camera Three.js camera to update
 * @param cameraState Camera state from application
 */
export function updateCameraFromState(
  camera: THREE.PerspectiveCamera | THREE.OrthographicCamera,
  cameraState: CameraState
): void {
  const { position, target, up, fov } = cameraState
  
  // Update camera position
  camera.position.set(position[0], position[1], position[2])
  
  // Update camera to look at target
  camera.lookAt(new THREE.Vector3(target[0], target[1], target[2]))
  
  // Update up vector
  camera.up.set(up[0], up[1], up[2])
  
  // Update FOV if perspective camera
  if (camera instanceof THREE.PerspectiveCamera) {
    camera.fov = fov
    camera.updateProjectionMatrix()
  }
}

/**
 * Get default camera state for 3D mode
 * @returns Default camera state
 */
export function getDefaultCameraState(): CameraState {
  return {
    position: [5, 5, 5],
    target: [0, 0, 0],
    up: [0, 1, 0],
    fov: 75,
    near: 0.1,
    far: 1000,
  }
}

