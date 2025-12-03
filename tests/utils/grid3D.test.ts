import { describe, it, expect } from 'vitest'
import * as THREE from 'three'
import { createGrid3D, createAxes3D } from '../../src/utils/grid3D'

describe('3D Grid Utilities', () => {
  describe('createGrid3D', () => {
    it('creates a grid helper', () => {
      const grid = createGrid3D()
      expect(grid).toBeInstanceOf(THREE.GridHelper)
    })

    it('creates grid with default parameters', () => {
      const grid = createGrid3D()
      expect(grid).toBeDefined()
    })

    it('creates grid with custom size and divisions', () => {
      const grid = createGrid3D(20, 10, 0xffffff)
      expect(grid).toBeInstanceOf(THREE.GridHelper)
    })

    it('creates grid with custom color', () => {
      const grid = createGrid3D(10, 10, 0xff0000)
      expect(grid).toBeInstanceOf(THREE.GridHelper)
    })
  })

  describe('createAxes3D', () => {
    it('creates axes group', () => {
      const axes = createAxes3D()
      expect(axes).toBeInstanceOf(THREE.Group)
    })

    it('creates axes with default length', () => {
      const axes = createAxes3D()
      expect(axes.children.length).toBe(3) // X, Y, Z axes
    })

    it('creates axes with custom length', () => {
      const axes = createAxes3D(10)
      expect(axes.children.length).toBe(3)
    })

    it('creates axes with custom colors', () => {
      const axes = createAxes3D(5, { x: 0xff0000, y: 0x00ff00, z: 0x0000ff })
      expect(axes.children.length).toBe(3)
    })

    it('creates axes with default colors (red, green, blue)', () => {
      const axes = createAxes3D(5)
      // All three axes should be present
      expect(axes.children.length).toBe(3)
      // Each should be an ArrowHelper
      axes.children.forEach(child => {
        expect(child).toBeInstanceOf(THREE.ArrowHelper)
      })
    })
  })
})

