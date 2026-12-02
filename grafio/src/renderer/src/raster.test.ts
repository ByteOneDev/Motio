import { describe, expect, it } from 'vitest'
import { buildPdf } from './pdf'
import { composite, ellipsePoints, fillMask, hexToRgba, linePoints, mirrorPoints, paintMask, pixelsToSvg, rectPoints, rgbaToHex, type Pixels } from './raster'

function image(w: number, h: number, fill = '#ffffff'): Pixels {
  const data = new Uint8ClampedArray(w * h * 4)
  const c = hexToRgba(fill)
  for (let i = 0; i < w * h; i++) data.set(c, i * 4)
  return { width: w, height: h, data }
}

describe('couleurs', () => {
  it('convertit dans les deux sens', () => {
    expect(hexToRgba('#f00')).toEqual([255, 0, 0, 255])
    expect(hexToRgba('#11223380')).toEqual([17, 34, 51, 128])
    expect(rgbaToHex([255, 128, 0, 255])).toBe('#ff8000')
    expect(rgbaToHex([0, 0, 0, 0])).toBe('#00000000')
  })
})

describe('pot de peinture', () => {
  it('remplit la zone reliée, arrêtée par un mur', () => {
    const img = image(5, 5)
    for (const [x, y] of linePoints(2, 0, 2, 4)) img.data.set([0, 0, 0, 255], (y * 5 + x) * 4)
    const mask = fillMask(img, 0, 0)
    expect(mask.reduce((a, b) => a + b, 0)).toBe(10)
    paintMask(img, mask, [255, 0, 0, 255])
    expect(rgbaToHex([...img.data.slice(0, 4)])).toBe('#ff0000')
    expect(rgbaToHex([...img.data.slice(4 * 4, 4 * 4 + 4)])).toBe('#ffffff')
  })

  it('tient compte de la tolérance et du mode « toute l’image »', () => {
    const img = image(3, 1)
    img.data.set([250, 250, 250, 255], 4)
    img.data.set([0, 0, 0, 255], 8)
    expect([...fillMask(img, 0, 0, 0)]).toEqual([1, 0, 0])
    expect([...fillMask(img, 0, 0, 0.05)]).toEqual([1, 1, 0])
    const two = image(3, 1)
    two.data.set([0, 0, 0, 255], 4)
    expect([...fillMask(two, 0, 0, 0, false)]).toEqual([1, 0, 1])
  })
})

describe('formes', () => {
  it('trace des lignes sans trou', () => {
    expect(linePoints(0, 0, 3, 1)).toHaveLength(4)
    expect(linePoints(0, 0, 0, 0)).toEqual([[0, 0]])
  })
  it('dessine rectangles et ellipses, pleins ou en contour', () => {
    expect(rectPoints(0, 0, 3, 2, true)).toHaveLength(12)
    expect(rectPoints(3, 2, 0, 0, false)).toHaveLength(10)
    const full = ellipsePoints(0, 0, 8, 8, true).length
    const ring = ellipsePoints(0, 0, 8, 8, false).length
    expect(ring).toBeLessThan(full)
    expect(full).toBeGreaterThan(50)
  })
  it('ajoute les symétriques', () => {
    expect(mirrorPoints([[0, 0]], 4, 4, true, true)).toEqual([[0, 0], [3, 0], [0, 3], [3, 3]])
  })
})

describe('exports', () => {
  it('fusionne les pixels voisins de même couleur en SVG', () => {
    const img = image(4, 1, '#00000000')
    img.data.set([255, 0, 0, 255, 255, 0, 0, 255], 0)
    img.data.set([0, 0, 255, 128], 12)
    const svg = pixelsToSvg(img, 10)
    expect(svg).toContain('<rect x="0" y="0" width="2" height="1" fill="#ff0000"/>')
    expect(svg).toContain('fill-opacity="0.502"')
    expect(svg).toContain('width="40"')
  })

  it('superpose les calques avec leur transparence', () => {
    const base = image(1, 1, '#0000ff')
    const top = image(1, 1, '#ff0000')
    expect([...composite(1, 1, [base, { data: top.data, opacity: 0.5 }].map((l) => ({ data: l.data, opacity: 'opacity' in l ? l.opacity : 1 })))]).toEqual([128, 0, 128, 255])
  })

  it('écrit un PDF dont la table des objets est juste', () => {
    const jpeg = new Uint8Array([0xff, 0xd8, 1, 2, 3, 0xff, 0xd9])
    const pdf = buildPdf([
      { width: 595, height: 842, jpeg, pixelWidth: 10, pixelHeight: 14 },
      { width: 595, height: 842, jpeg, pixelWidth: 10, pixelHeight: 14 },
    ])
    const text = new TextDecoder('latin1').decode(pdf)
    expect(text.startsWith('%PDF-1.4')).toBe(true)
    expect(text).toContain('/Count 2')
    const xref = Number(/startxref\n(\d+)/.exec(text)![1])
    expect(text.slice(xref, xref + 4)).toBe('xref')
    // Chaque entrée de la table pointe bien sur « n 0 obj ».
    const entries = text.slice(xref).split('\n').slice(3, 10)
    entries.forEach((line, i) => {
      const at = Number(line.slice(0, 10))
      expect(text.slice(at, at + `${i + 1} 0 obj`.length)).toBe(`${i + 1} 0 obj`)
    })
  })
})

describe('sprites de départ', () => {
  it('font 16 × 16 et n’utilisent que des couleurs connues', async () => {
    const { SPRITES, SPRITE_COLORS, spriteRgba } = await import('./pixel/sprites')
    expect(SPRITES.length).toBeGreaterThanOrEqual(8)
    for (const s of SPRITES) {
      expect(s.rows, s.id).toHaveLength(16)
      for (const row of s.rows) {
        expect(row.length, `${s.id} : « ${row} »`).toBe(16)
        for (const ch of row) expect(ch === '.' || ch in SPRITE_COLORS, `${s.id} : ${ch}`).toBe(true)
      }
      expect(spriteRgba(s).some((v, i) => i % 4 === 3 && v === 255)).toBe(true)
    }
  })

  it('sont symétriques là où ils doivent l’être (contour)', async () => {
    const { SPRITES } = await import('./pixel/sprites')
    for (const id of ['heart', 'coin', 'gem', 'potion', 'tree']) {
      const s = SPRITES.find((x) => x.id === id)!
      for (const row of s.rows) {
        const outline = [...row].map((c) => (c === 'K' ? 'K' : '.')).join('')
        expect(outline.slice(0, 15), `${id} : ${row}`).toBe([...outline.slice(0, 15)].reverse().join(''))
      }
    }
  })
})
