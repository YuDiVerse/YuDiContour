import { expect, it, vi } from 'vitest'
import { BoxGeometry, Mesh, Scene, type WebGLRenderer } from 'three'
import { Shadow } from '../../src/render3d/shadow'

const gl = { getScissorTest: () => true, setScissorTest: vi.fn(), setRenderTarget: vi.fn(), setClearColor: vi.fn(), clear: vi.fn(), render: vi.fn() } as unknown as WebGLRenderer

it('hides the shadow from below the ground, and shows it again from above', () => {
  const shadow = new Shadow()
  const isSeenFrom = (z: number) => {
    shadow.lookFrom([5, 5, z])
    return shadow.floor.visible
  }
  expect(isSeenFrom(5)).toBe(false)
  shadow.update(gl, new Scene(), [new Mesh(new BoxGeometry(2, 2, 2))], 'z', [0, 0, 0, 1])
  expect([5, -5, 5].map(isSeenFrom)).toEqual([true, false, true])
  // Without surfaces there is no shadow
  shadow.update(gl, new Scene(), [], 'z', [0, 0, 0, 1])
  expect(isSeenFrom(5)).toBe(false)
})
