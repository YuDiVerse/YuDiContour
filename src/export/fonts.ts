/** The fonts of a picture as CSS, so that a file shows its texts on every computer. */

const asDataUrl = (blob: Blob) => new Promise<string>((resolve, reject) => {
  const reader = new FileReader()
  reader.onload = () => resolve(String(reader.result))
  reader.onerror = () => reject(reader.error)
  reader.readAsDataURL(blob)
})

/** `U+0000-00FF, U+0131`: whether one of the letters is in it. A font without a range has all of them. */
function hasLetter(range: string, letters: ReadonlySet<string>): boolean {
  const parts = [...range.matchAll(/U\+([0-9a-f?]+)(?:-([0-9a-f]+))?/gi)]
    .map(([, from, to]) => [parseInt(from.replaceAll('?', '0'), 16), parseInt(to ?? from.replaceAll('?', 'f'), 16)])
  return parts.length === 0 || [...letters].some(letter => parts.some(([from, to]) => letter.codePointAt(0)! >= from && letter.codePointAt(0)! <= to))
}

/** `used`: the letters of each family. A font of the page has a file for each group of letters, and only those with one of these come into the picture. */
export async function fontStyles(used: ReadonlyMap<string, ReadonlySet<string>>): Promise<string> {
  const rules = [...document.styleSheets].flatMap(sheet => {
    try {
      return [...sheet.cssRules].map(rule => ({ rule, base: sheet.href ?? location.href }))
    } catch {
      // A sheet of a browser extension
      return []
    }
  })
  const found = await Promise.all(rules.map(async ({ rule, base }) => {
    if (!(rule instanceof CSSFontFaceRule)) return ''
    const [family, weight, style, range] = ['font-family', 'font-weight', 'font-style', 'unicode-range'].map(name => rule.style.getPropertyValue(name).replace(/["']/g, '').trim())
    const letters = used.get(family)
    const [, address] = /url\("?([^")]+)"?\)/.exec(rule.style.getPropertyValue('src')) ?? []
    if (!letters || !address || !hasLetter(range, letters)) return ''
    const url = address.startsWith('data:') ? address : await asDataUrl(await (await fetch(new URL(address, base))).blob())
    return `@font-face{font-family:"${family}";font-weight:${weight || '400'};font-style:${style || 'normal'};${range && `unicode-range:${range};`}src:url(${url})}`
  }))
  return found.join('')
}
