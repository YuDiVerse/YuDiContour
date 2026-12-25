import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { sizeOf } from '../../../src/core/board/pictureFile'
import { CARD_SIZE, joinShare, splitShare, type ShareFile } from '../../../src/core/board/shareFile'
import { jpeg, movingPng, movingWebp, png, webpOf } from './images'

describe('the size of a picture', () => {
  it('is in its first bytes', () => {
    expect(sizeOf(png(960, 600))).toEqual({ type: 'image/png', width: 960, height: 600 })
    expect(sizeOf(webpOf(960, 600))).toEqual({ type: 'image/webp', width: 960, height: 600 })
    expect(sizeOf(jpeg(1200, 630))).toEqual({ type: 'image/jpeg', width: 1200, height: 630 })
  })

  it('is right for a real file', () => {
    expect(sizeOf(readFileSync('public/pictures/examples/ripple-dark.webp'))).toEqual({ type: 'image/webp', width: 720, height: 450 })
  })

  it('is unknown for everything else, for a cut file and for one that moves', () => {
    const text = (value: string) => new TextEncoder().encode(value)
    for (const bytes of [
      new Uint8Array(), text('<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"/>'), text('GIF89a........'), text('<!doctype html><script>alert(1)</script>'),
      png(10, 10).slice(0, 20), webpOf(10, 10).slice(0, 14), jpeg(10, 10).slice(0, 10), movingWebp(10, 10), movingPng(10, 10),
      // A JPEG whose parts lead around in a circle would never end
      Uint8Array.of(0xff, 0xd8, 0xff, 0xe0, 0, 0, 0xff, 0xe0),
    ]) expect(sizeOf(bytes)).toBeNull()
  })
})

describe('the file that shares a board', () => {
  const good = (): ShareFile => ({ content: Uint8Array.of(1), light: webpOf(960, 600), dark: png(960, 600), card: jpeg(CARD_SIZE.width, CARD_SIZE.height), scenes: Uint8Array.of(2, 3), data: null })

  it('comes back as it was', () => {
    expect(splitShare(joinShare(good()))).toEqual(good())
  })

  it('has only pictures that are pictures, and not larger than a screen', () => {
    for (const change of [{ light: Uint8Array.of(1, 2) }, { dark: png(60_000, 60_000) }, { dark: png(0, 10) }, { card: png(1200, 630) }, { light: webpOf(2001, 10) }, { light: new Uint8Array() }]) {
      expect(splitShare(joinShare({ ...good(), ...change }))).toBeNull()
    }
    const heavy = new Uint8Array(701 * 1024)
    heavy.set(png(10, 10))
    expect(splitShare(joinShare({ ...good(), light: heavy }))).toBeNull()
  })
})
