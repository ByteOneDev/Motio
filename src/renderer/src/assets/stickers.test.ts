import { describe, expect, it } from 'vitest'
import { parsePath, pathBounds } from '@/engine/svgPath'
import { createEmptyProject } from '@/model/factories'
import { createVectorLayers } from '@/model/vector'
import { findIcon, ICON_CATEGORIES, ICONS, searchIcons } from '@/model/icons'
import { STICKER_CATEGORIES, STICKERS, stickerSvg } from './stickers'

describe('éléments graphiques', () => {
  it('sont nombreux, rangés dans des catégories connues, avec des identifiants uniques', () => {
    expect(STICKERS.length).toBeGreaterThanOrEqual(45)
    expect(new Set(STICKERS.map((s) => s.id)).size).toBe(STICKERS.length)
    const cats = new Set<string>(STICKER_CATEGORIES.map((c) => c.id))
    for (const s of STICKERS) expect(cats.has(s.category), s.id).toBe(true)
  })

  it('ont des tracés valides, qui tiennent (à peu près) dans leur dessin', () => {
    for (const s of STICKERS) {
      for (const e of s.art.elements) {
        for (const p of e.paths) {
          const b = pathBounds(parsePath(p.d))!
          expect(b, `${s.id} / ${e.name}`).not.toBeNull()
          expect(b.x).toBeGreaterThan(-30)
          expect(b.y).toBeGreaterThan(-30)
          expect(b.x + b.width).toBeLessThan(s.art.width + 30)
          expect(b.y + b.height).toBeLessThan(s.art.height + 30)
        }
      }
    }
  })

  it('deviennent un calque par élément', () => {
    const bubble = STICKERS.find((s) => s.id === 'bubble-think')!
    const layers = createVectorLayers(createEmptyProject(), bubble.art)
    expect(layers.map((l) => l.name)).toEqual(['Nuage', 'Rond moyen', 'Petit rond'])
    expect(stickerSvg(bubble)).toContain('<path')
  })
})

describe('icônes', () => {
  it('sont plusieurs centaines, toutes dans une catégorie', () => {
    expect(ICONS.length).toBeGreaterThan(300)
    const cats = new Set(ICON_CATEGORIES.map((c) => c.id))
    expect(ICONS.every((i) => cats.has(i.category))).toBe(true)
  })

  it('gardent les identifiants des anciens projets et se cherchent sans accents', () => {
    for (const id of ['mouse-pointer-2', 'arrow-big-down', 'volume-2', 'map-pin']) expect(findIcon(id)).toBeDefined()
    expect(searchIcons('ECLAIR').map((i) => i.id)).toContain('zap')
    expect(searchIcons('cafe').map((i) => i.id)).toContain('coffee')
  })
})
