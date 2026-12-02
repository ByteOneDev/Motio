/**
 * Sprites de départ (16 × 16, création originale) : à modifier, à recolorer ou à combiner.
 * Une lettre = une couleur, « . » = transparent.
 */

export const SPRITE_COLORS: Record<string, string> = {
  K: '#1a1c2c',
  R: '#ff004d',
  W: '#fff1e8',
  Y: '#ffec27',
  O: '#ffa300',
  C: '#29adff',
  B: '#1d2b53',
  L: '#c2c3c7',
  G: '#00e436',
  D: '#008751',
  N: '#ab5236',
  P: '#ff77a8',
}

export interface Sprite {
  id: string
  label: string
  rows: string[]
}

const E = '................'

export const SPRITES: Sprite[] = [
  {
    id: 'heart',
    label: 'Cœur',
    rows: [E, E, '...KKK...KKK....', '..KRRRK.KRRRK...', '.KRWRRRKRRRRRK..', '.KRWRRRRRRRRRK..', '.KRRRRRRRRRRRK..', '..KRRRRRRRRRK...', '...KRRRRRRRK....', '....KRRRRRK.....', '.....KRRRK......', '......KRK.......', '.......K........', E, E, E],
  },
  {
    id: 'star',
    label: 'Étoile',
    rows: [E, '.......K........', '......KYK.......', '......KYK.......', '.....KYYYK......', 'KKKKKKYYYKKKKKK.', '.KYYYYYYYYYYYK..', '..KYYYYYYYYYK...', '...KYYYYYYYK....', '...KYYYOYYYK....', '..KYYYOKOYYYK...', '..KYYOK.KOYYK...', '.KYOK.....KOYK..', '.KKK.......KKK..', E, E],
  },
  {
    id: 'coin',
    label: 'Pièce',
    rows: [E, E, '.....KKKKK......', '....KYYYYYK.....', '...KYWYYYYOK....', '...KYWYOOYOK....', '...KYWYOYYOK....', '...KYYYOYYOK....', '...KYYYOYYOK....', '...KYYOOOYOK....', '...KYYYYYYOK....', '....KOOOOOK.....', '.....KKKKK......', E, E, E],
  },
  {
    id: 'gem',
    label: 'Gemme',
    rows: [E, E, '....KKKKKKK.....', '...KWCCBCCCK....', '..KWCCBBBCCCK...', '.KKKKKKKKKKKKK..', '.KCWCCBBBCCCBK..', '..KCWCBBBCCBK...', '...KCCBBBCBK....', '....KCBBBBK.....', '.....KCBBK......', '......KBK.......', '.......K........', E, E, E],
  },
  {
    id: 'potion',
    label: 'Potion',
    rows: [E, '......KKK.......', '......KNK.......', '......KNK.......', '.....KKKKK......', '......KLK.......', '......KLK.......', '....KKLLLKK.....', '...KLLLLLLLK....', '..KLWPPPPPPPK...', '..KWPPPPPPPPK...', '..KPPPPPPPWPK...', '..KPPPPPPPPPK...', '...KPPPPPPPK....', '....KKKKKKK.....', E],
  },
  {
    id: 'ghost',
    label: 'Fantôme',
    rows: [E, E, '.....KKKKK......', '....KWWWWWK.....', '...KWWWWWWWK....', '..KWWWWWWWWWK...', '..KWBBWWWBBWK...', '..KWBKWWWBKWK...', '..KWWWWWWWWWK...', '..KWWWWWWWWWK...', '..KWWWWWWWWWK...', '..KWWWWWWWWWK...', '..KWKWWKWWKWK...', '..KK.KK.KK.KK...', E, E],
  },
  {
    id: 'smiley',
    label: 'Sourire',
    rows: [E, E, '.....KKKKK......', '...KKYYYYYKK....', '..KYYYYYYYYYK...', '..KYYKYYYKYYK...', '.KYYYKYYYKYYYK..', '.KYYYYYYYYYYYK..', '.KYKYYYYYYYKYK..', '.KYYKYYYYYKYYK..', '..KYYKKKKKYYK...', '..KYYYYYYYYYK...', '...KKYYYYYKK....', '.....KKKKK......', E, E],
  },
  {
    id: 'tree',
    label: 'Sapin',
    rows: [E, '.......K........', '......KGK.......', '.....KGGGK......', '....KGGDGGK.....', '...KGGGGGDGK....', '....KKGGGKK.....', '...KGGDGGGGK....', '..KGGGGGGDGGK...', '.KGGDGGGGGGGGK..', '.KKKKKKKKKKKKK..', '......KNK.......', '......KNK.......', '.....KKNKK......', E, E],
  },
]

/** Sprite → pixels RGBA (16 × 16). */
export function spriteRgba(sprite: Sprite): Uint8ClampedArray {
  const out = new Uint8ClampedArray(16 * 16 * 4)
  sprite.rows.forEach((row, y) => {
    ;[...row].forEach((ch, x) => {
      const hex = SPRITE_COLORS[ch]
      if (!hex) return
      const i = (y * 16 + x) * 4
      out[i] = parseInt(hex.slice(1, 3), 16)
      out[i + 1] = parseInt(hex.slice(3, 5), 16)
      out[i + 2] = parseInt(hex.slice(5, 7), 16)
      out[i + 3] = 255
    })
  })
  return out
}
