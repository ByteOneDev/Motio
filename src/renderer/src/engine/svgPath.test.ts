import { describe, expect, it } from 'vitest'
import { ellipsePath, multiply, parsePath, pathBounds, pathLength, polyPath, rectPath, serializePath, transformPath, type Matrix } from './svgPath'

const close = (a: number, b: number, eps = 0.05) => expect(Math.abs(a - b)).toBeLessThan(eps)

describe('lecture des tracés', () => {
  it('convertit les commandes relatives et abrégées en absolu', () => {
    expect(serializePath(parsePath('m10 10 h20 v10 h-20 z'))).toBe('M10 10L30 10L30 20L10 20Z')
    expect(serializePath(parsePath('M0 0 10 0 10 10'))).toBe('M0 0L10 0L10 10')
  })

  it('reflète les points de contrôle de S et T', () => {
    const segs = parsePath('M0 0 C0 10 10 10 10 0 S20 -10 20 0')
    expect(segs[2]).toMatchObject({ c: 'C', x1: 10, y1: -10, x2: 20, y2: -10, x: 20, y: 0 })
    const q = parsePath('M0 0 Q5 10 10 0 T20 0')
    expect(q[2]).toMatchObject({ c: 'Q', x1: 15, y1: -10, x: 20, y: 0 })
  })

  it('lit les drapeaux d’arc collés et convertit les arcs en courbes', () => {
    const segs = parsePath('M0 10a10 10 0 1110 10')
    expect(segs.every((s) => s.c === 'M' || s.c === 'C')).toBe(true)
    const end = segs.at(-1) as { x: number; y: number }
    close(end.x, 10)
    close(end.y, 20)
  })

  it('refuse un tracé invalide', () => {
    expect(() => parsePath('M0 0 L10')).toThrow()
    expect(() => parsePath('12 4')).toThrow()
  })
})

describe('géométrie', () => {
  it('mesure un cercle et sa boîte', () => {
    const segs = parsePath(ellipsePath(50, 50, 20, 20))
    close(pathLength(segs), 2 * Math.PI * 20, 0.5)
    const b = pathBounds(segs)!
    close(b.x, 30, 0.1)
    close(b.width, 40, 0.1)
  })

  it('applique une transformation affine', () => {
    const m: Matrix = multiply([2, 0, 0, 2, 0, 0], [1, 0, 0, 1, 5, 5])
    const out = transformPath(parsePath(rectPath(0, 0, 10, 10)), m)
    expect(pathBounds(out)).toEqual({ x: 10, y: 10, width: 20, height: 20 })
  })

  it('convertit les formes de base', () => {
    expect(polyPath('0,0 10,0 10,10', true)).toBe('M0 0L10 0L10 10Z')
    expect(polyPath('0 0', false)).toBe('')
    expect(rectPath(0, 0, 0, 10)).toBe('')
    expect(pathBounds(parsePath(rectPath(0, 0, 100, 50, 10)))).toEqual({ x: 0, y: 0, width: 100, height: 50 })
  })
})
