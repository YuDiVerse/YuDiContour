import { rowAt, stopsOf } from '../core/formula/edit'
import { latexOfRow } from '../core/formula/latex'
import type { Path, Row, Span } from '../core/formula/row'
import { boxOfGlyph, type FormulaOutline, type Glyph } from '../core/text/outline'

/**
 * Where each sign of a formula is in its picture. Every sign gets a colour of its own in the LaTeX, and the outlines
 * bring it back. All lengths are parts of the size of the text, y goes down, and 0 is the base line.
 */

export interface Box { left: number; top: number; right: number; bottom: number }
interface Mark { path: Path; index: number; isEmpty: boolean; glyphs: Glyph[] }
export interface Picture { width: number; top: number; bottom: number; marks: readonly Mark[] }

/** The LaTeX for `formulaSoon`, and what turns its outlines into the picture. */
export function markedLatex(row: Row): { latex: string; read: (outline: FormulaOutline) => Picture } {
  const marks: Mark[] = []
  const latex = latexOfRow(row, (inside, path, index, isEmpty) => {
    marks.push({ path, index, isEmpty, glyphs: [] })
    return `\\textcolor{#${marks.length.toString(16).padStart(6, '0')}}{${inside}}`
  })
  return {
    latex: `\\displaystyle ${latex}`,
    read: ({ width, ascent, descent, glyphs }) => {
      const mine = marks.map((mark): Mark => ({ ...mark, glyphs: [] }))
      for (const glyph of glyphs) mine[parseInt(glyph.color?.slice(1) ?? '', 16) - 1]?.glyphs.push(glyph)
      return { width, top: -ascent, bottom: descent, marks: mine }
    },
  }
}

const samePath = (one: Path, other: Path) => one.length === other.length && one.every(([atom, row], depth) => atom === other[depth][0] && row === other[depth][1])

function around(boxes: readonly Box[]): Box | null {
  if (boxes.length === 0) return null
  return { left: Math.min(...boxes.map(box => box.left)), top: Math.min(...boxes.map(box => box.top)), right: Math.max(...boxes.map(box => box.right)), bottom: Math.max(...boxes.map(box => box.bottom)) }
}

const boxOfMark = ({ glyphs }: Mark) => around(glyphs.flatMap(glyph => {
  const box = boxOfGlyph(glyph)
  return box ? [{ left: box.min[0], top: box.min[1], right: box.max[0], bottom: box.max[1] }] : []
}))

/** Whether a sign is one of some others, or in one of them. The empty places between them count too. */
export function isMarkIn(mark: Mark, { path, from, to }: Span): boolean {
  const isDeeper = mark.path.length > path.length
  if (!samePath(mark.path.slice(0, path.length), path)) return false
  const index = isDeeper ? mark.path[path.length][0] : mark.index
  return index >= from && (index < to || (index === to && !isDeeper && mark.isEmpty))
}

/** Around some signs with everything in them. */
export const boxOf = (picture: Picture, span: Span): Box | null => around(picture.marks.filter(mark => isMarkIn(mark, span)).flatMap(mark => boxOfMark(mark) ?? []))

const emptyAt = (picture: Picture, path: Path, at: number) => picture.marks.find(mark => mark.isEmpty && mark.index === at && samePath(mark.path, path))
export function boxOfEmpty(picture: Picture, path: Path, at: number): Box | null {
  const mark = emptyAt(picture, path, at)
  return mark ? boxOfMark(mark) : null
}

/** The line of the cursor. */
export function cursorBox(picture: Picture, row: Row, path: Path, at: number): Box {
  const here = rowAt(row, path)
  const empty = emptyAt(picture, path, at)
  const [before, next] = [boxOf({ ...picture, marks: picture.marks.filter(mark => !mark.isEmpty || mark.path.length > path.length) }, { path, from: at - 1, to: at }), boxOf(picture, { path, from: at, to: at + 1 })]
  const near = empty ?? picture.marks.find(mark => samePath(mark.path, path) && (mark.index === at - 1 || mark.index === at)) ?? picture.marks.find(mark => samePath(mark.path, path))
  const glyph = near?.glyphs[0]
  const size = glyph ? Math.abs(glyph.scale[1]) * 1000 : 1
  const base = glyph?.at[1] ?? 0
  const emptyBox = empty && boxOfMark(empty)
  const x = emptyBox ? (emptyBox.left + emptyBox.right) / 2 : before && here[at] && next ? (before.right + next.left) / 2 : before ? before.right + 0.05 * size : next ? next.left - 0.05 * size : 0
  // As high as what is beside it, so that one sees whether it is behind a fraction or in it
  const beside = emptyBox ? [] : [before, here[at] ? next : null].filter(box => box !== null)
  return { left: x, right: x, top: Math.min(base - 0.8 * size, ...beside.map(box => box.top)), bottom: Math.max(base + 0.25 * size, ...beside.map(box => box.bottom)) }
}

/** How far a point is from a box, and 0 in it. */
export const distance = (box: Box, x: number, y: number) => Math.hypot(Math.max(box.left - x, 0, x - box.right), Math.max(box.top - y, 0, y - box.bottom))

/** The place for the cursor that is nearest to a point. */
export function nearestStop(picture: Picture, row: Row, x: number, y: number): { path: Path; at: number } {
  let [best, least] = [{ path: [] as Path, at: row.length }, Infinity]
  for (const { path, at } of stopsOf(row)) {
    const box = cursorBox(picture, row, path, at)
    // The smallest one wins where two are as near, so one can get into an exponent
    const far = distance(box, x, y) + 0.02 * (box.bottom - box.top)
    if (far < least) [best, least] = [{ path, at }, far]
  }
  return best
}

/** The sign under a point, with a little room around it for fingers. */
export function signAt(picture: Picture, x: number, y: number, room: number): { path: Path; at: number; isEmpty: boolean } | null {
  let [best, least]: [Mark | null, number] = [null, Infinity]
  for (const mark of picture.marks) {
    const box = boxOfMark(mark)
    if (!box) continue
    // In a bracket or under a root there are smaller ones
    const far = distance(box, x, y) + 0.01 * (box.right - box.left) * (box.bottom - box.top)
    if (distance(box, x, y) <= room && far < least) [best, least] = [mark, far]
  }
  return best && { path: best.path, at: best.index, isEmpty: best.isEmpty }
}
