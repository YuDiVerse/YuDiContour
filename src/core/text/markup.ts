/** The few marks that a model may use in an answer. What is not one of them stays a text, and nothing becomes HTML or a link. */

export interface Piece { type: 'text' | 'bold' | 'code' | 'formula'; text: string }
export type Block =
  | { type: 'paragraph'; pieces: Piece[] }
  | { type: 'list'; isNumbered: boolean; items: Piece[][] }
  | { type: 'code'; text: string }

/** `$5 and $6` is money: a formula has no space inside its marks, and no digit follows them. */
const MARK = /`([^`\n]+)`|\*\*(\S(?:[^\n]*?\S)?)\*\*|\$\$([^$]+)\$\$|\\\[([^]+?)\\\]|\\\((.+?)\\\)|\$(?!\s)((?:\\.|[^$\\\n])+?)(?<!\s)\$(?!\d)/g

export function readPieces(text: string): Piece[] {
  const pieces: Piece[] = []
  let end = 0
  for (const match of text.matchAll(MARK)) {
    if (match.index > end) pieces.push({ type: 'text', text: text.slice(end, match.index) })
    const [all, code, bold, ...formulas] = match
    pieces.push(code !== undefined ? { type: 'code', text: code } : bold !== undefined ? { type: 'bold', text: bold }
      : { type: 'formula', text: formulas.find(one => one !== undefined)!.trim() })
    end = match.index + all.length
  }
  if (end < text.length) pieces.push({ type: 'text', text: text.slice(end) })
  return pieces
}

const ITEM = /^\s*(?:[-*•]|(\d+)[.)])\s+(.*)$/

export function readMarkup(text: string): Block[] {
  const blocks: Block[] = []
  let lines: string[] = []
  const finish = () => {
    if (lines.length > 0) blocks.push({ type: 'paragraph', pieces: readPieces(lines.join('\n')) })
    lines = []
  }
  const all = text.replace(/\r\n/g, '\n').split('\n')
  for (let at = 0; at < all.length; at++) {
    const line = all[at]
    if (/^\s*```/.test(line)) {
      finish()
      const code: string[] = []
      // The end can still be on its way
      while (++at < all.length && !/^\s*```/.test(all[at])) code.push(all[at])
      blocks.push({ type: 'code', text: code.join('\n') })
      continue
    }
    const item = ITEM.exec(line)
    if (item) {
      finish()
      const isNumbered = item[1] !== undefined
      const last = blocks.at(-1)
      if (last?.type === 'list' && last.isNumbered === isNumbered) last.items.push(readPieces(item[2]))
      else blocks.push({ type: 'list', isNumbered, items: [readPieces(item[2])] })
      continue
    }
    if (line.trim() === '') finish()
    else lines.push(line.replace(/^#{1,6}\s+(.*)$/, '**$1**'))
  }
  finish()
  return blocks
}
