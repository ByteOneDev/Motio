import { ellipsePath } from '@/engine/svgPath'
import type { ArtworkElement, ArtworkPath, VectorArtwork } from '@/model/vector'

/**
 * Éléments graphiques de la suite (création originale, libres d'usage) : flèches dessinées,
 * bulles, badges, soulignements, décorations, cadres, visages.
 *
 * Ils sont générés par du code (courbes lissées, traits effilés, formes aléatoires reproductibles)
 * plutôt que dessinés à la main. Chaque élément d'un dessin devient un calque vectoriel à part :
 * une bulle et ses petits ronds, un visage et ses yeux s'animent séparément.
 */

export interface Sticker {
  id: string
  label: string
  category: string
  art: VectorArtwork
}

export const STICKER_CATEGORIES = [
  { id: 'arrows', label: 'Flèches dessinées' },
  { id: 'bubbles', label: 'Bulles' },
  { id: 'badges', label: 'Badges et rubans' },
  { id: 'marks', label: 'Soulignements et annotations' },
  { id: 'deco', label: 'Décorations' },
  { id: 'frames', label: 'Cadres' },
  { id: 'faces', label: 'Visages' },
] as const

const C = { violet: '#7c5cff', pink: '#ff4d8d', yellow: '#ffd60a', teal: '#2ec4b6', white: '#ffffff', ink: '#101218', sky: '#38bdf8', orange: '#f97316', red: '#ef4444', green: '#22c55e' }

// --- Outils de dessin ------------------------------------------------------------

type Pt = [number, number]
const r2 = (v: number) => Math.round(v * 100) / 100

function rng(seed: number) {
  let s = seed >>> 0
  return () => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = Math.imul(s ^ (s >>> 15), s | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const fill = (d: string, color: string, fillRule: 'nonzero' | 'evenodd' = 'nonzero'): ArtworkPath => ({ d, fill: color, stroke: null, strokeWidth: 0, fillRule })
const line = (d: string, color: string, width: number): ArtworkPath => ({ d, fill: null, stroke: color, strokeWidth: width, fillRule: 'nonzero' })
const el = (name: string, ...paths: ArtworkPath[]): ArtworkElement => ({ name, paths })

function poly(points: Pt[], closed = true): string {
  return `M${points.map(([x, y]) => `${r2(x)} ${r2(y)}`).join('L')}${closed ? 'Z' : ''}`
}

/** Courbe lisse (Catmull-Rom → Bézier) passant par tous les points. */
function smooth(points: Pt[], closed: boolean, tension = 1): string {
  const n = points.length
  if (n < 3) return poly(points, closed)
  const at = (i: number) => (closed ? points[(i + n) % n] : points[Math.max(0, Math.min(n - 1, i))])
  let d = `M${r2(points[0][0])} ${r2(points[0][1])}`
  const last = closed ? n : n - 1
  for (let i = 0; i < last; i++) {
    const p0 = at(i - 1)
    const p1 = at(i)
    const p2 = at(i + 1)
    const p3 = at(i + 2)
    const k = tension / 6
    d += `C${r2(p1[0] + (p2[0] - p0[0]) * k)} ${r2(p1[1] + (p2[1] - p0[1]) * k)} ${r2(p2[0] - (p3[0] - p1[0]) * k)} ${r2(p2[1] - (p3[1] - p1[1]) * k)} ${r2(p2[0])} ${r2(p2[1])}`
  }
  return closed ? `${d}Z` : d
}

const circle = (cx: number, cy: number, r: number) => ellipsePath(cx, cy, r, r)

function starPoints(cx: number, cy: number, outer: number, inner: number, n: number, rot = -90): Pt[] {
  return Array.from({ length: n * 2 }, (_, i) => {
    const a = ((rot + (i * 180) / n) * Math.PI) / 180
    const r = i % 2 ? inner : outer
    return [cx + r * Math.cos(a), cy + r * Math.sin(a)] as Pt
  })
}

/** Contour d'un rayon variable autour d'un centre (formes organiques, sceaux, nuages). */
function radial(cx: number, cy: number, samples: number, radius: (a: number, i: number) => number): Pt[] {
  return Array.from({ length: samples }, (_, i) => {
    const a = (i / samples) * Math.PI * 2
    const r = radius(a, i)
    return [cx + r * Math.cos(a), cy + r * Math.sin(a)] as Pt
  })
}

/**
 * Trait de pinceau : une forme fermée qui suit une ligne et s'effile aux extrémités
 * (`width(t)` donne l'épaisseur le long du trait, t de 0 à 1).
 */
function brush(center: Pt[], width: (t: number) => number): string {
  const left: Pt[] = []
  const right: Pt[] = []
  center.forEach((p, i) => {
    const a = center[Math.max(0, i - 1)]
    const b = center[Math.min(center.length - 1, i + 1)]
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1
    const nx = -(b[1] - a[1]) / len
    const ny = (b[0] - a[0]) / len
    const w = width(i / (center.length - 1)) / 2
    left.push([p[0] + nx * w, p[1] + ny * w])
    right.push([p[0] - nx * w, p[1] - ny * w])
  })
  return smooth([...left, ...right.reverse()], true, 0.9)
}

/** Points le long d'une courbe de Bézier quadratique. */
function quad(a: Pt, c: Pt, b: Pt, steps = 24): Pt[] {
  return Array.from({ length: steps + 1 }, (_, i) => {
    const t = i / steps
    const u = 1 - t
    return [u * u * a[0] + 2 * u * t * c[0] + t * t * b[0], u * u * a[1] + 2 * u * t * c[1] + t * t * b[1]] as Pt
  })
}

/** Pointe de flèche (deux traits) à l'extrémité `tip`, dans la direction venant de `from`. */
function arrowHead(from: Pt, tip: Pt, size: number): string {
  const a = Math.atan2(tip[1] - from[1], tip[0] - from[0])
  const p = (da: number): Pt => [tip[0] - size * Math.cos(a + da), tip[1] - size * Math.sin(a + da)]
  return poly([p(0.5), tip, p(-0.5)], false)
}

function heart(cx: number, cy: number, s: number): string {
  return `M${r2(cx)} ${r2(cy + s * 0.9)}C${r2(cx - s * 1.4)} ${r2(cy)} ${r2(cx - s * 0.9)} ${r2(cy - s * 0.95)} ${r2(cx)} ${r2(cy - s * 0.35)}C${r2(cx + s * 0.9)} ${r2(cy - s * 0.95)} ${r2(cx + s * 1.4)} ${r2(cy)} ${r2(cx)} ${r2(cy + s * 0.9)}Z`
}

function sparkle(cx: number, cy: number, r: number): string {
  return `M${r2(cx)} ${r2(cy - r)}Q${r2(cx)} ${r2(cy)} ${r2(cx + r)} ${r2(cy)}Q${r2(cx)} ${r2(cy)} ${r2(cx)} ${r2(cy + r)}Q${r2(cx)} ${r2(cy)} ${r2(cx - r)} ${r2(cy)}Q${r2(cx)} ${r2(cy)} ${r2(cx)} ${r2(cy - r)}Z`
}

function roundRect(x: number, y: number, w: number, h: number, r: number): string {
  return `M${x + r} ${y}H${x + w - r}Q${x + w} ${y} ${x + w} ${y + r}V${y + h - r}Q${x + w} ${y + h} ${x + w - r} ${y + h}H${x + r}Q${x} ${y + h} ${x} ${y + h - r}V${y + r}Q${x} ${y} ${x + r} ${y}Z`
}

const art = (width: number, height: number, ...elements: ArtworkElement[]): VectorArtwork => ({ width, height, elements })

// --- Catalogue -------------------------------------------------------------------

function arrows(): Sticker[] {
  const s = (id: string, label: string, a: VectorArtwork): Sticker => ({ id: `arrow-${id}`, label, category: 'arrows', art: a })
  const curve = quad([20, 150], [70, 20], [210, 60])
  const loopPts = [...quad([20, 160], [60, 60], [120, 90]), ...quad([120, 90], [190, 130], [130, 160]).slice(1), ...quad([130, 160], [80, 160], [110, 110]).slice(1), ...quad([110, 110], [150, 50], [230, 40]).slice(1)]
  const zig: Pt[] = [[20, 120], [70, 60], [110, 120], [160, 60], [215, 110]]
  const down = quad([40, 20], [180, 30], [130, 170])
  const spiralPts = radial(120, 110, 60, (_a, i) => 14 + i * 1.3).map(([x, y], i) => [x, y + i * 0.2] as Pt)
  return [
    s('curve', 'Flèche courbe', art(240, 180, el('Trait', line(smooth(curve, false), C.ink, 9)), el('Pointe', line(arrowHead(curve[curve.length - 3], curve[curve.length - 1], 34), C.ink, 9)))),
    s('loop', 'Flèche à boucle', art(250, 190, el('Trait', line(smooth(loopPts, false), C.pink, 9)), el('Pointe', line(arrowHead(loopPts[loopPts.length - 3], loopPts[loopPts.length - 1], 32), C.pink, 9)))),
    s('zigzag', 'Flèche en zigzag', art(240, 180, el('Trait', line(poly(zig, false), C.violet, 10)), el('Pointe', line(arrowHead(zig[3], zig[4], 32), C.violet, 10)))),
    s('down', 'Flèche « ici »', art(220, 200, el('Trait', line(smooth(down, false), C.orange, 10)), el('Pointe', line(arrowHead(down[down.length - 3], down[down.length - 1], 34), C.orange, 10)))),
    s('spiral', 'Flèche en spirale', art(240, 220, el('Trait', line(smooth(spiralPts, false), C.teal, 8)), el('Pointe', line(arrowHead(spiralPts[spiralPts.length - 3], spiralPts[spiralPts.length - 1], 28), C.teal, 8)))),
    s('bold', 'Grosse flèche', art(240, 140, el('Flèche', fill(poly([[10, 50], [140, 50], [140, 15], [230, 70], [140, 125], [140, 90], [10, 90]]), C.yellow)))),
    s('double', 'Double flèche', art(260, 120, el('Trait', line('M40 60H220', C.ink, 9)), el('Pointe gauche', line(arrowHead([80, 60], [25, 60], 30), C.ink, 9)), el('Pointe droite', line(arrowHead([180, 60], [235, 60], 30), C.ink, 9)))),
    s('brush', 'Flèche au pinceau', art(260, 140, el('Trait', fill(brush(quad([15, 100], [120, 40], [215, 70]), (t) => 6 + 18 * Math.sin(Math.PI * t * 0.95)), C.pink)), el('Pointe', fill(poly([[200, 40], [250, 78], [192, 102]]), C.pink)))),
  ]
}

function bubbles(): Sticker[] {
  const s = (id: string, label: string, a: VectorArtwork): Sticker => ({ id: `bubble-${id}`, label, category: 'bubbles', art: a })
  const cloud = radial(150, 100, 64, (a) => 80 + 9 * Math.abs(Math.sin(a * 4))).map(([x, y]) => [150 + (x - 150) * 1.45, y] as Pt)
  const shout = radial(140, 110, 28, (_a, i) => (i % 2 ? 62 : 100) + (i % 4 === 0 ? 8 : 0))
  return [
    s('round', 'Bulle ronde', art(260, 220, el('Bulle', fill(`${ellipsePath(130, 95, 115, 80)}${poly([[70, 150], [45, 210], [120, 168]])}`, C.white)))),
    s('square', 'Bulle carrée', art(260, 220, el('Bulle', fill(`${roundRect(10, 10, 240, 150, 26)}${poly([[180, 150], [210, 212], [130, 158]])}`, C.white)))),
    s('chat', 'Bulle de discussion', art(260, 200, el('Bulle', fill(`${roundRect(30, 10, 220, 130, 40)}${poly([[60, 110], [10, 170], [110, 128]])}`, C.violet)), el('Points', fill(`${circle(100, 75, 11)}${circle(140, 75, 11)}${circle(180, 75, 11)}`, C.white)))),
    s('think', 'Bulle de pensée', art(300, 260, el('Nuage', fill(smooth(cloud, true), C.white)), el('Rond moyen', fill(circle(70, 205, 18), C.white)), el('Petit rond', fill(circle(40, 238, 11), C.white)))),
    s('shout', 'Bulle « cri »', art(280, 230, el('Éclat', fill(poly(shout), C.yellow)), el('Contour', line(poly(shout), C.ink, 6)))),
    s('duo', 'Deux bulles', art(280, 220, el('Bulle 1', fill(`${roundRect(10, 10, 170, 100, 28)}${poly([[40, 100], [25, 145], [85, 106]])}`, C.sky)), el('Bulle 2', fill(`${roundRect(100, 100, 170, 100, 28)}${poly([[230, 190], [255, 218], [200, 196]])}`, C.pink)))),
  ]
}

function badges(): Sticker[] {
  const s = (id: string, label: string, a: VectorArtwork): Sticker => ({ id: `badge-${id}`, label, category: 'badges', art: a })
  const seal = radial(120, 120, 120, (a) => 100 + 7 * Math.cos(a * 18))
  return [
    s('burst', 'Explosion', art(240, 240, el('Éclat', fill(poly(starPoints(120, 120, 115, 80, 16)), C.yellow)), el('Centre', fill(circle(120, 120, 62), C.orange)))),
    s('star', 'Étoile', art(240, 230, el('Étoile', fill(smooth(starPoints(120, 125, 112, 52, 5), true, 0.25), C.yellow)), el('Reflet', fill(sparkle(150, 85, 18), C.white)))),
    s('seal', 'Sceau', art(240, 240, el('Sceau', fill(smooth(seal, true), C.pink)), el('Anneau', line(circle(120, 120, 74), C.white, 5)))),
    s('ribbon', 'Ruban', art(320, 140, el('Queue gauche', fill(poly([[10, 50], [70, 50], [70, 120], [10, 120], [35, 85]]), '#c13a6c')), el('Queue droite', fill(poly([[310, 50], [250, 50], [250, 120], [310, 120], [285, 85]]), '#c13a6c')), el('Ruban', fill(roundRect(45, 25, 230, 80, 8), C.pink)))),
    s('tag', 'Étiquette prix', art(260, 160, el('Étiquette', fill(`${poly([[70, 20], [240, 20], [240, 140], [70, 140], [15, 80]])}${circle(65, 80, 12)}`, C.teal, 'evenodd')))),
    s('check', 'Pastille validée', art(220, 220, el('Pastille', fill(smooth(radial(110, 110, 72, (a) => 100 + 6 * Math.cos(a * 12)), true), C.green)), el('Coche', line(poly([[70, 112], [98, 140], [152, 82]], false), C.white, 16)))),
    s('medal', 'Médaille', art(200, 260, el('Ruban gauche', fill(poly([[55, 10], [95, 10], [110, 120], [70, 120]]), C.sky)), el('Ruban droit', fill(poly([[145, 10], [105, 10], [90, 120], [130, 120]]), C.violet)), el('Médaille', fill(circle(100, 170, 70), C.yellow)), el('Étoile', fill(poly(starPoints(100, 172, 38, 17, 5)), C.orange)))),
    s('shield', 'Écusson', art(200, 240, el('Écusson', fill('M100 10L185 40V115C185 170 145 210 100 230C55 210 15 170 15 115V40Z', C.violet)), el('Bande', fill('M100 40L160 62V115C160 155 132 185 100 200Z', '#5b3fd6')))),
  ]
}

function marks(): Sticker[] {
  const s = (id: string, label: string, a: VectorArtwork): Sticker => ({ id: `mark-${id}`, label, category: 'marks', art: a })
  const r = rng(7)
  // Entourage griffonné : un peu plus d'un tour d'ellipse, d'un seul geste, qui dérive légèrement.
  const scribble = Array.from({ length: 90 }, (_, i) => {
    const t = (i / 89) * Math.PI * 2.18 - 0.4
    const drift = 1 + 0.045 * (t / (Math.PI * 2))
    return [160 + 138 * drift * Math.cos(t) + 4 * Math.sin(3 * t), 72 + 54 * drift * Math.sin(t) - 6 * (t / (Math.PI * 2))] as Pt
  })
  const marker: Pt[] = [...Array.from({ length: 9 }, (_, i) => [10 + i * 30, 15 + r() * 8] as Pt), ...Array.from({ length: 9 }, (_, i) => [250 - i * 30, 62 + r() * 8] as Pt)]
  const wave = Array.from({ length: 13 }, (_, i) => [10 + i * 20, 40 + (i % 2 ? -18 : 18)] as Pt)
  return [
    s('underline', 'Soulignement pinceau', art(300, 60, el('Trait', fill(brush(quad([10, 38], [150, 18], [290, 34]), (t) => 6 + 16 * Math.sin(Math.PI * t)), C.yellow)))),
    s('double', 'Double soulignement', art(300, 70, el('Trait 1', line(smooth(quad([12, 22], [150, 12], [288, 24]), false), C.pink, 7)), el('Trait 2', line(smooth(quad([30, 52], [160, 40], [270, 50]), false), C.pink, 7)))),
    s('wave', 'Vague', art(260, 80, el('Vague', line(smooth(wave, false), C.teal, 8)))),
    s('circle', 'Entourage', art(320, 150, el('Entourage', line(smooth(scribble, false), C.red, 7)))),
    s('marker', 'Surligneur', art(260, 80, el('Surligneur', fill(smooth(marker, true, 0.5), '#ffd60a99')))),
    s('tick', 'Coche manuscrite', art(180, 160, el('Coche', fill(brush([...quad([15, 85], [40, 110], [62, 140]), ...quad([62, 140], [100, 60], [165, 15]).slice(1)], (t) => 8 + 12 * Math.sin(Math.PI * Math.min(1, t * 1.2))), C.green)))),
    s('cross', 'Croix manuscrite', art(170, 170, el('Trait 1', fill(brush(quad([20, 20], [80, 90], [150, 150]), (t) => 6 + 14 * Math.sin(Math.PI * t)), C.red)), el('Trait 2', fill(brush(quad([150, 20], [90, 80], [20, 150]), (t) => 6 + 14 * Math.sin(Math.PI * t)), C.red)))),
    s('exclaim', 'Points d’exclamation', art(160, 200, el('Barre 1', fill(brush(quad([45, 20], [48, 70], [52, 125]), (t) => 22 - 14 * t), C.orange)), el('Point 1', fill(circle(54, 165, 12), C.orange)), el('Barre 2', fill(brush(quad([110, 20], [108, 70], [106, 125]), (t) => 22 - 14 * t), C.orange)), el('Point 2', fill(circle(105, 165, 12), C.orange)))),
  ]
}

function deco(): Sticker[] {
  const s = (id: string, label: string, a: VectorArtwork): Sticker => ({ id: `deco-${id}`, label, category: 'deco', art: a })
  const blob = (seed: number, cx: number, cy: number, r: number) => {
    const rand = rng(seed)
    const k = Array.from({ length: 7 }, () => 0.75 + rand() * 0.45)
    return smooth(radial(cx, cy, 7, (_a, i) => r * k[i]), true)
  }
  const confetti = (): ArtworkElement[] => {
    const rand = rng(21)
    const colors = [C.pink, C.yellow, C.teal, C.violet]
    const groups = colors.map(() => '' as string)
    for (let i = 0; i < 36; i++) {
      const x = 15 + rand() * 250
      const y = 15 + rand() * 170
      const g = i % colors.length
      if (rand() > 0.5) groups[g] += circle(x, y, 4 + rand() * 4)
      else {
        const a = rand() * Math.PI
        const w = 6 + rand() * 6
        const h = 3 + rand() * 3
        const pt = (dx: number, dy: number): Pt => [x + dx * Math.cos(a) - dy * Math.sin(a), y + dx * Math.sin(a) + dy * Math.cos(a)]
        groups[g] += poly([pt(-w, -h), pt(w, -h), pt(w, h), pt(-w, h)])
      }
    }
    return groups.map((d, i) => el(`Confettis ${i + 1}`, fill(d, colors[i])))
  }
  const rays = Array.from({ length: 12 }, (_, i) => {
    const a = (i / 12) * Math.PI * 2
    return `M${r2(110 + 50 * Math.cos(a))} ${r2(110 + 50 * Math.sin(a))}L${r2(110 + (i % 2 ? 80 : 100) * Math.cos(a))} ${r2(110 + (i % 2 ? 80 : 100) * Math.sin(a))}`
  }).join('')
  const dots = Array.from({ length: 16 }, (_, i) => {
    const a = (i / 16) * Math.PI * 2
    return circle(110 + 88 * Math.cos(a), 110 + 88 * Math.sin(a), i % 2 ? 6 : 9)
  }).join('')
  const waveBand = (y: number) => {
    const top = Array.from({ length: 9 }, (_, i) => [i * 40, y + (i % 2 ? -14 : 14)] as Pt)
    return `${smooth(top, false)}L320 160L0 160Z`
  }
  return [
    s('sparkle', 'Étincelle', art(200, 200, el('Étincelle', fill(sparkle(100, 100, 92), C.yellow)))),
    s('sparkles', 'Trois étincelles', art(240, 220, el('Grande', fill(sparkle(95, 120, 85), C.yellow)), el('Moyenne', fill(sparkle(190, 55, 40), C.yellow)), el('Petite', fill(sparkle(195, 170, 24), C.yellow)))),
    s('confetti', 'Confettis', art(280, 200, ...confetti())),
    s('blob', 'Forme organique', art(240, 240, el('Forme', fill(blob(5, 120, 120, 110), C.violet)))),
    s('blobs', 'Deux formes', art(280, 240, el('Forme 1', fill(blob(9, 110, 130, 95), C.pink)), el('Forme 2', fill(blob(14, 190, 95, 70), '#ff4d8dAA')))),
    s('rays', 'Rayons', art(220, 220, el('Rayons', line(rays, C.yellow, 9)))),
    s('dots', 'Couronne de points', art(220, 220, el('Points', fill(dots, C.teal)))),
    s('hearts', 'Cœurs', art(240, 200, el('Grand cœur', fill(heart(100, 110, 70), C.pink)), el('Petit cœur', fill(heart(195, 60, 30), C.red)))),
    s('waves', 'Vagues de fond', art(320, 160, el('Vague claire', fill(waveBand(60), '#38bdf8AA')), el('Vague foncée', fill(waveBand(95), C.sky)))),
    s('stars', 'Ciel étoilé', art(260, 200, ...[[60, 60, 30], [180, 50, 20], [130, 130, 38], [220, 150, 16], [40, 160, 14]].map(([x, y, r], i) => el(`Étoile ${i + 1}`, fill(poly(starPoints(x, y, r, r * 0.45, 5)), C.yellow))))),
  ]
}

function frames(): Sticker[] {
  const s = (id: string, label: string, a: VectorArtwork): Sticker => ({ id: `frame-${id}`, label, category: 'frames', art: a })
  const corners = (w: number, h: number, k: number) =>
    `M10 ${10 + k}V10H${10 + k}M${w - 10 - k} 10H${w - 10}V${10 + k}M${w - 10} ${h - 10 - k}V${h - 10}H${w - 10 - k}M${10 + k} ${h - 10}H10V${h - 10 - k}`
  return [
    s('corners', 'Coins de cadrage', art(320, 200, el('Coins', line(corners(320, 200, 46), C.white, 8)))),
    s('rec', 'Viseur caméra', art(320, 200, el('Coins', line(corners(320, 200, 36), C.white, 6)), el('Voyant', fill(circle(40, 40, 10), C.red)))),
    s('rounded', 'Double cadre', art(300, 220, el('Cadre', line(roundRect(12, 12, 276, 196, 28), C.violet, 8)), el('Cadre intérieur', line(roundRect(30, 30, 240, 160, 18), C.pink, 4)))),
    s('polaroid', 'Photo instantanée', art(240, 280, el('Cadre', fill(`${roundRect(5, 5, 230, 270, 8)}${poly([[25, 25], [215, 25], [215, 215], [25, 215]])}`, C.white, 'evenodd')), el('Ruban adhésif', fill(poly([[90, -8], [160, -2], [156, 26], [86, 20]]), '#ffd60acc')))),
    s('brackets', 'Crochets', art(300, 180, el('Crochet gauche', line('M60 15H25V165H60', C.yellow, 10)), el('Crochet droit', line('M240 15H275V165H240', C.yellow, 10)))),
  ]
}

function faces(): Sticker[] {
  const s = (id: string, label: string, a: VectorArtwork): Sticker => ({ id: `face-${id}`, label, category: 'faces', art: a })
  const head = el('Visage', fill(circle(110, 110, 100), C.yellow))
  return [
    s('smile', 'Sourire', art(220, 220, head, el('Yeux', fill(`${ellipsePath(75, 85, 11, 16)}${ellipsePath(145, 85, 11, 16)}`, C.ink)), el('Bouche', line(smooth(quad([60, 130], [110, 180], [160, 130]), false), C.ink, 10)), el('Joues', fill(`${circle(52, 125, 14)}${circle(168, 125, 14)}`, '#ff4d8d66')))),
    s('wink', 'Clin d’œil', art(220, 220, head, el('Œil ouvert', fill(ellipsePath(75, 85, 11, 16), C.ink)), el('Œil fermé', line(smooth(quad([128, 88], [145, 74], [162, 88]), false), C.ink, 9)), el('Bouche', line(smooth(quad([65, 130], [110, 170], [158, 125]), false), C.ink, 10)))),
    s('wow', 'Surprise', art(220, 220, head, el('Yeux', fill(`${circle(75, 85, 15)}${circle(145, 85, 15)}`, C.ink)), el('Bouche', fill(ellipsePath(110, 150, 22, 28), C.ink)))),
    s('love', 'Coup de cœur', art(220, 220, head, el('Yeux', fill(`${heart(73, 88, 24)}${heart(147, 88, 24)}`, C.red)), el('Bouche', line(smooth(quad([65, 135], [110, 175], [155, 135]), false), C.ink, 10)))),
    s('cool', 'Cool', art(220, 220, head, el('Lunettes', fill(`${roundRect(35, 68, 66, 40, 14)}${roundRect(119, 68, 66, 40, 14)}M100 80H120V90H100Z`, C.ink)), el('Bouche', line(smooth(quad([75, 145], [120, 160], [150, 135]), false), C.ink, 10)))),
    s('think', 'Réflexion', art(220, 220, head, el('Yeux', fill(`${circle(80, 85, 11)}${circle(140, 80, 11)}`, C.ink)), el('Sourcil', line('M120 55Q140 44 162 54', C.ink, 7)), el('Bouche', line('M80 145H140', C.ink, 9)))),
  ]
}

export const STICKERS: Sticker[] = [...arrows(), ...bubbles(), ...badges(), ...marks(), ...deco(), ...frames(), ...faces()]

const BY_ID = new Map(STICKERS.map((s) => [s.id, s]))
export const findSticker = (id: string) => BY_ID.get(id)

/** Le dessin en SVG (aperçus, et image d'incrustation dans Cutio). */
export function stickerSvg(sticker: Sticker, pad = 12): string {
  const { width, height, elements } = sticker.art
  const paths = elements
    .flatMap((e) => e.paths)
    .map((p) => {
      const color = (c: string | null, attr: string) => (!c ? `${attr}="none"` : c.length === 9 ? `${attr}="${c.slice(0, 7)}" ${attr}-opacity="${(parseInt(c.slice(7), 16) / 255).toFixed(3)}"` : `${attr}="${c}"`)
      return `<path d="${p.d}" ${color(p.fill, 'fill')} ${color(p.stroke, 'stroke')} stroke-width="${p.strokeWidth}" fill-rule="${p.fillRule}" stroke-linecap="round" stroke-linejoin="round"/>`
    })
    .join('')
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${-pad} ${-pad} ${width + pad * 2} ${height + pad * 2}" width="${width + pad * 2}" height="${height + pad * 2}">${paths}</svg>`
}

export const stickerDataUrl = (sticker: Sticker) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(stickerSvg(sticker))}`
