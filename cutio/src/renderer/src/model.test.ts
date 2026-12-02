import { describe, expect, it } from 'vitest'
import { compile, editDuration, emptyEdit, insertionIndex, layoutMain, mainClipFor, parseEdit, removeClips, serializeEdit, splitFree, splitMain, type Edit, type MediaItem } from './model'

const video = (id: string, duration = 10): MediaItem => ({ id, kind: 'video', name: id, src: `blob:${id}`, path: `/v/${id}.mp4`, width: 1920, height: 1080, duration, generated: null, thumb: null })
const image: MediaItem = { id: 'img', kind: 'image', name: 'logo', src: 'data:image/png;base64,AA', path: null, width: 400, height: 200, duration: 0, generated: null, thumb: null }

function edit(): Edit {
  const e = emptyEdit()
  e.media = [video('a'), video('b', 6), image]
  e.main = [mainClipFor(e.media[0], { in: 2, out: 6 }), mainClipFor(e.media[1]), mainClipFor(image)]
  return e
}

describe('piste magnétique', () => {
  it('enchaîne les clips sans trou', () => {
    const p = layoutMain(edit().main)
    expect(p.map((c) => [c.start, c.end])).toEqual([
      [0, 4],
      [4, 10],
      [10, 14],
    ])
    expect(editDuration(edit())).toBe(14)
  })

  it('fait chevaucher les clips pendant un fondu enchaîné, pas pendant un fondu au noir', () => {
    const e = edit()
    e.main[1].transition = { kind: 'fade', duration: 1 }
    e.main[2].transition = { kind: 'dip', duration: 1 }
    expect(layoutMain(e.main).map((c) => c.start)).toEqual([0, 3, 9])
    const project = compile(e)
    const [a, b, c] = project.layers
    expect(b.animIn?.preset).toBe('fade')
    expect(a.animOut).toBeNull()
    expect(b.animOut?.duration).toBe(0.5)
    expect(c.animIn?.duration).toBe(0.5)
  })

  it('limite la transition à la moitié des clips', () => {
    const e = edit()
    e.main[1].transition = { kind: 'fade', duration: 10 }
    expect(layoutMain(e.main)[1].start).toBe(2)
  })
})

describe('opérations', () => {
  it('coupe un clip en deux à la tête de lecture, zooms compris', () => {
    const e = edit()
    e.main[0].zooms = [
      { id: 'z1', at: 0.5, duration: 1, scale: 2, cx: 0.5, cy: 0.5, ramp: 0.2 },
      { id: 'z2', at: 3, duration: 1, scale: 2, cx: 0.5, cy: 0.5, ramp: 0.2 },
    ]
    const r = splitMain(e, 1.5)!
    const [left, right] = r.edit.main
    expect([left.in, left.out, right.in, right.out]).toEqual([2, 3.5, 3.5, 6])
    expect(left.zooms.map((z) => z.id)).toEqual(['z1'])
    expect(right.zooms[0].at).toBeCloseTo(1.5)
    expect(editDuration(r.edit)).toBe(14)
    expect(splitMain(e, 0.05)).toBeNull()
  })

  it('resserre la piste après une suppression et retire la transition du nouveau premier clip', () => {
    const e = edit()
    e.main[1].transition = { kind: 'fade', duration: 1 }
    const r = removeClips(e, [e.main[0].id])
    expect(r.main[0].transition).toBeNull()
    expect(editDuration(r)).toBe(10)
  })

  it('coupe un clip libre', () => {
    const e = edit()
    e.music = [{ id: 'm', mediaId: 'a', in: 0, out: 8, volume: 1, start: 2, fadeIn: 1, fadeOut: 1, x: 0.5, y: 0.5, size: 0.3 }]
    const r = splitFree(e, 'music', 'm', 5)!
    expect(r.music.map((c) => [c.start, c.in, c.out, c.fadeIn, c.fadeOut])).toEqual([
      [2, 0, 3, 1, 0],
      [5, 3, 8, 0, 1],
    ])
  })

  it('insère entre deux clips selon la position', () => {
    expect(insertionIndex(edit(), 1)).toBe(0)
    expect(insertionIndex(edit(), 3)).toBe(1)
    expect(insertionIndex(edit(), 100)).toBe(3)
  })
})

describe('compilation et fichier', () => {
  it('donne une ressource par clip (un même rush peut se chevaucher) et applique le mixage', () => {
    const e = edit()
    e.main.push({ ...mainClipFor(e.media[0]), transition: { kind: 'fade', duration: 0.5 } })
    e.mix.video = { volume: 0.5, muted: false }
    const p = compile(e)
    expect(new Set(p.assets.map((a) => a.id)).size).toBe(p.assets.length)
    expect(p.layers.filter((l) => l.type === 'media')).toHaveLength(4)
    expect(p.layers[0].type === 'media' && p.layers[0].props.volume).toBe(0.5)
    expect(p.duration).toBe(editDuration(e))
  })

  it('relit un montage enregistré, sans les URL temporaires', () => {
    const e = edit()
    e.titles = [{ id: 't', start: 1, duration: 2, text: 'Salut', style: 'title', position: 'center', animation: 'fade' }]
    const back = parseEdit(serializeEdit(e))
    expect(back.main).toEqual(e.main)
    expect(back.media[0].src).toBe('')
    expect(back.media[2].src).toBe(image.src)
    expect(() => parseEdit('{"format":"autre"}')).toThrow()
  })
})
