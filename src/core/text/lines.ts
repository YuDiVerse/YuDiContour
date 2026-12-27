/** The lines of a plain text. A line that is wider than `width` breaks between two words, and a word that is wider breaks anywhere. */
export function linesOf(text: string, width: number, widthOf: (text: string) => number): string[] {
  return text.replaceAll('\r\n', '\n').split('\n').flatMap(paragraph => {
    if (!(width < Infinity) || widthOf(paragraph) <= width) return [paragraph]
    const lines: string[] = []
    let line = ''
    for (const word of paragraph.split(' ')) {
      const longer = line === '' ? word : `${line} ${word}`
      if (widthOf(longer) <= width) {
        line = longer
        continue
      }
      if (line !== '') lines.push(line)
      line = ''
      for (const letter of word) {
        if (line !== '' && widthOf(line + letter) > width) {
          lines.push(line)
          line = ''
        }
        line += letter
      }
    }
    return [...lines, line]
  })
}
