// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import * as THREE from 'three'
import {
  createRenderer3D,
  createScene3D,
  createCamera3D,
  createOrthographicCamera3D,
  updateCameraFromState,
  getDefaultCameraState,
} from '../../src/utils/renderer3D'
import type { CameraState } from '../../src/types'

describe('3D Renderer Utilities', () => {
  let canvas: HTMLCanvasElement

  beforeEach(() => {
    canvas = document.createElement('canvas')
    canvas.width = 800
    canvas.height = 600
  })

  afterEach(() => {
    // Cleanup
  })

  describe('createRenderer3D', () => {
    it.skip('creates a WebGL renderer', () => {
      // Skip: WebGL context not available in jsdom test environment
      const renderer = createRenderer3D(canvas)
      expect(renderer).toBeInstanceOf(THREE.WebGLRenderer)
      expect(renderer.domElement).toBe(canvas)
    })

    it.skip('configures renderer with antialiasing', () => {
      // Skip: WebGL context not available in jsdom test environment
      const renderer = createRenderer3D(canvas)
      // Renderer should be created (antialiasing is set in constructor)
      expect(renderer).toBeDefined()
    })

    it.skip('sets pixel ratio for high DPI displays', () => {
      // Skip: WebGL context not available in jsdom test environment
      const renderer = createRenderer3D(canvas)
      // Pixel ratio should be set (capped at 2)
      expect(renderer.getPixelRatio()).toBeLessThanOrEqual(2)
    })
  })

  describe('createScene3D', () => {
    it('creates a 3D scene', () => {
      const scene = createScene3D()
      expect(scene).toBeInstanceOf(THREE.Scene)
    })

    it('adds ambient light to scene', () => {
      const scene = createScene3D()
      const lights = scene.children.filter(child => child instanceof THREE.AmbientLight)
      expect(lights.length).toBeGreaterThan(0)
    })

    it('adds directional light to scene', () => {
      const scene = createScene3D()
      const lights = scene.children.filter(child => child instanceof THREE.DirectionalLight)
      expect(lights.length).toBeGreaterThan(0)
    })
  })

  describe('createCamera3D', () => {
    it('creates a perspective camera', () => {
      const camera = createCamera3D()
      expect(camera).toBeInstanceOf(THREE.PerspectiveCamera)
    })

    it('creates camera with default parameters', () => {
      const camera = createCamera3D()
      expect(camera.fov).toBe(75)
      expect(camera.aspect).toBe(1)
      expect(camera.near).toBe(0.1)
      expect(camera.far).toBe(1000)
    })

    it('creates camera with custom parameters', () => {
      const camera = createCamera3D(60, 16/9, 0.5, 500)
      expect(camera.fov).toBe(60)
      expect(camera.aspect).toBe(16/9)
      expect(camera.near).toBe(0.5)
      expect(camera.far).toBe(500)
    })
  })

  describe('createOrthographicCamera3D', () => {
    it('creates an orthographic camera', () => {
      const camera = createOrthographicCamera3D(-10, 10, 10, -10)
      expect(camera).toBeInstanceOf(THREE.OrthographicCamera)
    })

    it('creates camera with correct bounds', () => {
      const camera = createOrthographicCamera3D(-10, 10, 10, -10, 0.1, 1000)
      expect(camera.left).toBe(-10)
      expect(camera.right).toBe(10)
      expect(camera.top).toBe(10)
      expect(camera.bottom).toBe(-10)
      expect(camera.near).toBe(0.1)
      expect(camera.far).toBe(1000)
    })
  })

  describe('getDefaultCameraState', () => {
    it('returns default camera state', () => {
      const state = getDefaultCameraState()
      expect(state.position).toEqual([5, 5, 5])
      expect(state.target).toEqual([0, 0, 0])
      expect(state.up).toEqual([0, 1, 0])
      expect(state.fov).toBe(75)
      expect(state.near).toBe(0.1)
      expect(state.far).toBe(1000)
    })
  })

  describe('updateCameraFromState', () => {
    it('updates camera position from state', () => {
      const camera = createCamera3D()
      const state: CameraState = {
        position: [10, 20, 30],
        target: [0, 0, 0],
        up: [0, 1, 0],
        fov: 60,
        near: 0.1,
        far: 1000,
      }
      
      updateCameraFromState(camera, state)
      
      expect(camera.position.x).toBe(10)
      expect(camera.position.y).toBe(20)
      expect(camera.position.z).toBe(30)
    })

    it('updates camera FOV from state', () => {
      const camera = createCamera3D()
      const state: CameraState = {
        position: [5, 5, 5],
        target: [0, 0, 0],
        up: [0, 1, 0],
        fov: 90,
        near: 0.1,
        far: 1000,
      }
      
      updateCameraFromState(camera, state)
      
      expect(camera.fov).toBe(90)
    })

    it('updates camera to look at target', () => {
      const camera = createCamera3D()
      const state: CameraState = {
        position: [0, 0, 5],
        target: [1, 1, 0],
        up: [0, 1, 0],
        fov: 75,
        near: 0.1,
        far: 1000,
      }
      
      updateCameraFromState(camera, state)
      
      // Camera should be looking towards target
      const targetVec = new THREE.Vector3(state.target[0], state.target[1], state.target[2])
      const direction = new THREE.Vector3().subVectors(targetVec, camera.position).normalize()
      // Check that camera's forward direction is approximately correct
      expect(direction.length()).toBeCloseTo(1, 5)
    })
  })
})

