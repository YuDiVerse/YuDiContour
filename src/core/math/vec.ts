/** Vectors as plain tuples. The functions work for two and for three dimensions. */
export type Vec2 = [number, number]
export type Vec3 = [number, number, number]
export type Vec = Vec2 | Vec3

export function add<V extends Vec>(a: V, b: V): V {
  return (a.length === 2 ? [a[0] + b[0], a[1] + b[1]] : [a[0] + b[0], a[1] + b[1], a[2] + b[2]!]) as V
}

export function subtract<V extends Vec>(a: V, b: V): V {
  return (a.length === 2 ? [a[0] - b[0], a[1] - b[1]] : [a[0] - b[0], a[1] - b[1], a[2] - b[2]!]) as V
}

export function scale<V extends Vec>(v: V, factor: number): V {
  return (v.length === 2 ? [v[0] * factor, v[1] * factor] : [v[0] * factor, v[1] * factor, v[2] * factor]) as V
}

export function dot<V extends Vec>(a: V, b: V): number {
  return a.length === 2 ? a[0] * b[0] + a[1] * b[1] : a[0] * b[0] + a[1] * b[1] + a[2] * b[2]!
}

export function cross(a: Vec3, b: Vec3): Vec3 {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
}

export function length(v: Vec): number {
  return v.length === 2 ? Math.hypot(v[0], v[1]) : Math.hypot(v[0], v[1], v[2])
}

export function distance<V extends Vec>(a: V, b: V): number {
  return length(subtract(a, b))
}

/** The vector with length 1 in the same direction. The zero vector has no direction and stays zero. */
export function normalize<V extends Vec>(v: V): V {
  const size = length(v)
  return size > 0 ? scale(v, 1 / size) : v
}

/** The point at `t` on the way from `a` (t = 0) to `b` (t = 1). Both ends are exact. */
export function mix<V extends Vec>(a: V, b: V, t: number): V {
  return t === 1 ? b : add(a, scale(subtract(b, a), t))
}

export function isFiniteVec(v: Vec): boolean {
  return Number.isFinite(v[0]) && Number.isFinite(v[1]) && (v.length === 2 || Number.isFinite(v[2]))
}
