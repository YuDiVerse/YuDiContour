/** The beginnings of pictures, as the formats describe them. Nothing here is a picture that shows something. */

const text = (value: string) => [...value].map(letter => letter.charCodeAt(0))
const big = (value: number, bytes: number) => Array.from({ length: bytes }, (_, index) => Math.floor(value / 256 ** (bytes - 1 - index)) % 256)
const little = (value: number, bytes: number) => big(value, bytes).reverse()

export const png = (width: number, height: number, middle: number[] = []) =>
  Uint8Array.from([0x89, ...text('PNG\r\n'), 0x1a, 0x0a, ...big(13, 4), ...text('IHDR'), ...big(width, 4), ...big(height, 4), 8, 6, 0, 0, 0, 0, 0, 0, 0, ...middle, ...big(0, 4), ...text('IDAT'), 0, 0, 0, 0])
export const movingPng = (width: number, height: number) => png(width, height, [...big(8, 4), ...text('acTL'), ...big(2, 4), ...big(0, 4), 0, 0, 0, 0])

export const webpOf = (width: number, height: number) =>
  Uint8Array.from([...text('RIFF'), ...little(30, 4), ...text('WEBPVP8 '), ...little(18, 4), 0, 0, 0, 0x9d, 0x01, 0x2a, ...little(width, 2), ...little(height, 2), 0, 0])

export const movingWebp = (width: number, height: number) =>
  Uint8Array.from([...text('RIFF'), ...little(30, 4), ...text('WEBPVP8X'), ...little(10, 4), 2, 0, 0, 0, ...little(width - 1, 3), ...little(height - 1, 3)])

/** With a part before the one that has the size, as real ones have. */
export const jpeg = (width: number, height: number) =>
  Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0, 4, 1, 1, 0xff, 0xc0, 0, 11, 8, ...big(height, 2), ...big(width, 2), 1, 1, 0x11, 0, 0xff, 0xd9])
