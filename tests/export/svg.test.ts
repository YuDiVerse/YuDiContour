import { describe, expect, it } from 'vitest'
import { SvgContext } from '../../src/export/svg'

const ruler = { font: '', measureText: (text: string) => ({ width: 7 * text.length }) } as unknown as CanvasRenderingContext2D
const make = () => new SvgContext({ width: 200, height: 100 }, ruler)
const read = (svg: string) => {
  const { documentElement: root } = new DOMParser().parseFromString(svg, 'image/svg+xml')
  expect(root.querySelector('parsererror')).toBeNull()
  return root
}

describe('a picture as SVG', () => {
  it('has the lines, areas and circles at their places on the page', () => {
    const ctx = make()
    ctx.setTransform(2, 0, 0, 2, 10, 20)
    ctx.strokeStyle = '#ff0000'
    ctx.lineWidth = 3
    ctx.beginPath()
    ctx.moveTo(0, 0)
    ctx.lineTo(5, 10)
    ctx.stroke()
    ctx.beginPath()
    ctx.arc(10, 10, 4)
    ctx.fill()
    const root = read(ctx.finish('Two', '', 100, 50))
    const [line, circle] = root.querySelectorAll('path')
    expect(line.getAttribute('d')).toBe('M10 20L20 40')
    expect(line.getAttribute('stroke-width')).toBe('6')
    expect(circle.getAttribute('d')).toBe('M38 40A8 8 0 1 1 22 40A8 8 0 1 1 38 40Z')
    expect([root.getAttribute('width'), root.getAttribute('viewBox')]).toEqual(['100', '0 0 200 100'])
  })

  it('writes a transparent colour in a way that every program reads', () => {
    const ctx = make()
    ctx.fillStyle = '#ff000080'
    ctx.fillRect(0, 0, 5, 5)
    const rect = read(ctx.finish('Clear', '', 100, 50)).querySelector('rect')!
    expect([rect.getAttribute('fill'), rect.getAttribute('fill-opacity')]).toEqual(['#ff0000', '0.5'])
  })

  it('cuts at a frame until the state is restored', () => {
    const ctx = make()
    ctx.save()
    ctx.fillStyle = '#111111'
    ctx.beginPath()
    ctx.rect(0, 0, 10, 10)
    ctx.clip()
    ctx.fillRect(0, 0, 5, 5)
    ctx.restore()
    expect(ctx.fillStyle).toBe('#000000')
    ctx.fillRect(5, 5, 5, 5)
    const root = read(ctx.finish('Cut', '', 100, 50))
    const [inside, outside] = root.querySelectorAll('rect')
    const group = inside.closest('g')!
    expect(root.querySelector(group.getAttribute('clip-path')!.slice(4, -1))!.innerHTML).toContain('M0 0h10v10h-10Z')
    expect(outside.closest('g')).toBeNull()
  })

  it('never lets a text of a board become a part of the file', () => {
    const attack = `"><script>alert(1)</script>&\u0001'`
    const ctx = make()
    ctx.fillStyle = attack
    ctx.font = `bold 12px "${attack}"`
    ctx.fillText(attack, 1, 2)
    ctx.strokeStyle = attack
    ctx.beginPath()
    ctx.moveTo(0, 0)
    ctx.stroke()
    const root = read(ctx.finish(attack, '', 100, 50))
    expect(root.querySelector('script')).toBeNull()
    expect(root.querySelector('text')!.textContent).toBe(attack.replace('\u0001', ''))
    expect(root.querySelector('title')!.textContent).toBe(attack.replace('\u0001', ''))
  })
})
