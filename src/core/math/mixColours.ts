import type { Vec3 } from './vec'

/**
 * The colour between two others, in OKLCH: lightness, strength and hue change evenly. In RGB the way from red to
 * green leads through a dirty brown, and the way from blue to yellow through grey.
 * The matrices are those of Björn Ottosson, https://bottosson.github.io/posts/oklab/
 */

/** Red, green and blue from 0 to 255, and the opacity from 0 to 1. */
export type Rgba = readonly [red: number, green: number, blue: number, alpha: number]

const toLinear = (value: number) => (value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4)
const fromLinear = (value: number) => (value <= 0.0031308 ? 12.92 * value : 1.055 * value ** (1 / 2.4) - 0.055)

/** Weaker colours than this have no hue. A grey has about 1e-8. */
const NO_HUE = 2e-3

/** Lightness, strength and hue. */
function toLch([red, green, blue]: Rgba): Vec3 {
  const [r, g, b] = [toLinear(red / 255), toLinear(green / 255), toLinear(blue / 255)]
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b)
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b)
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
  const across = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s
  const up = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, Math.hypot(across, up), Math.atan2(up, across)]
}

function toRgb([light, strength, hue]: Vec3): Vec3 {
  const [across, up] = [strength * Math.cos(hue), strength * Math.sin(hue)]
  const l = (light + 0.3963377774 * across + 0.2158037573 * up) ** 3
  const m = (light - 0.1055613458 * across - 0.0638541728 * up) ** 3
  const s = (light - 0.0894841775 * across - 1.291485548 * up) ** 3
  return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s]
    .map(value => 255 * fromLinear(Math.min(1, Math.max(0, value)))) as Vec3
}

/** `part` 0 gives the first colour and 1 the second one, both exactly. */
export function mixColours(a: Rgba, b: Rgba, part: number): Rgba {
  const alpha = a[3] + part * (b[3] - a[3])
  if (part <= 0) return a
  if (part >= 1) return b
  if (a[0] === b[0] && a[1] === b[1] && a[2] === b[2]) return [a[0], a[1], a[2], alpha]
  const [first, last] = [toLch(a), toLch(b)]
  // A grey takes the hue of the other colour, because its own one is an accident
  const from = first[1] < NO_HUE ? last[2] : first[2]
  const way = first[1] < NO_HUE || last[1] < NO_HUE ? 0 : last[2] - first[2]
  const turn = way - 2 * Math.PI * Math.round(way / (2 * Math.PI))
  return [...toRgb([first[0] + part * (last[0] - first[0]), first[1] + part * (last[1] - first[1]), from + part * turn]), alpha]
}
