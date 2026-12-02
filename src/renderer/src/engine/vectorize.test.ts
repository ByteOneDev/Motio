import { describe, expect, it } from 'vitest'
import { parsePath, pathBounds } from './svgPath'
import { traceRegion, vectorize, type RasterImage } from './vectorize'

/** Image de test : fond blanc, carré rouge et disque bleu percé d'un trou. */
function scene(): RasterImage {
  const w = 60
  const h = 40
  const data = new Uint8ClampedArray(w * h * 4)
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const p = (y * w + x) * 4
      let c = [255, 255, 255]
      if (x >= 5 && x < 20 && y >= 10 && y < 25) c = [230, 30, 40]
      const d = Math.hypot(x - 42, y - 20)
      if (d < 12 && d >= 4) c = [20, 60, 220]
      data.set([...c, 255], p)
    }
  }
  return { width: w, height: h, data }
}

describe('contours', () => {
  it('suit le contour d’un carré et de son trou', () => {
    const inside = (x: number, y: number) => x >= 0 && y >= 0 && x < 5 && y < 5 && !(x === 2 && y === 2)
    const loops = traceRegion(inside, 0, 0, 5, 5)
    expect(loops).toHaveLength(2)
    expect(loops.map((l) => l.length).sort((a, b) => a - b)).toEqual([4, 20])
  })
})

describe('vectorisation', () => {
  it('sépare chaque forme en élément, sans le fond qui touche les bords', () => {
    const r = vectorize(scene(), { colors: 3, minArea: 0.001, smoothing: 0.5, removeBackground: true, grouping: 'element' })
    // Le blanc enfermé dans l'anneau n'est pas du fond (comme le blanc des yeux d'un personnage).
    expect(r.elements.map((e) => e.color)).toEqual(['#143cdc', '#e61e28', '#ffffff'])
    const [blue, red] = r.elements
    expect(blue.color).toBe('#143cdc')
    expect(red.color).toBe('#e61e28')
    const rb = pathBounds(parsePath(red.d))!
    expect(Math.round(rb.x)).toBe(5)
    expect(Math.round(rb.y)).toBe(10)
    expect(Math.round(rb.width)).toBe(15)
    // Le disque garde son trou : deux sous-chemins.
    expect(blue.d.match(/M/g)).toHaveLength(2)
  })

  it('garde le fond si demandé, et regroupe par couleur', () => {
    const r = vectorize(scene(), { colors: 3, removeBackground: false, grouping: 'color' })
    expect(r.elements.map((e) => e.color)).toEqual(['#ffffff', '#143cdc', '#e61e28'])
  })

  it('ignore les pixels transparents et les miettes', () => {
    const img = scene()
    for (let i = 3; i < img.data.length; i += 4) img.data[i] = img.data[i - 1] === 255 && img.data[i - 3] === 255 ? 0 : 255
    img.data.set([0, 0, 0, 255], (2 * 60 + 2) * 4) // un pixel isolé
    const r = vectorize(img, { colors: 4, minArea: 0.002 })
    expect(r.elements).toHaveLength(2)
  })

  it('donne toujours le même résultat', () => {
    expect(vectorize(scene(), { colors: 5 })).toEqual(vectorize(scene(), { colors: 5 }))
  })
})
