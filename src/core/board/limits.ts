/** What a board may contain. Checked for every import, load and change, so one place decides. */
export const LIMITS = {
  frames: 100,
  /** Frames inside each other */
  depth: 10,
  codeBytes: 50 * 1024,
  boardBytes: 512 * 1024,
  parameters: 50,
  nameLength: 100,
  /** The largest coordinate. Far beyond it, numbers cannot tell two neighbouring units apart */
  coordinate: 1e12,
  boardZoom: [5, 500],
  frameZoom: [0.1, 10],
  gridStep: [0.25, 20],
  objectsPerRun: 2000,
  pointsPerRun: 500_000,
  /** The code of a frame stops after this time. Loading packages does not count */
  runSeconds: 10,
  loadSeconds: 60,
} as const

export const byteLength = (text: string) => new TextEncoder().encode(text).length
