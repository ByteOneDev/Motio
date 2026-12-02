import { findSticker } from '@/assets/stickers'
import { BACKGROUND_PRESETS, createBackground, createIcon, createShape, createText, unit } from '@/model/factories'
import type { Layer, Project, TextLayer } from '@/model/schema'
import { createVectorLayers } from '@/model/vector'
import { blankPage, type DesignMode } from './designStore'

/**
 * Modèles de départ des studios Vecteur (logos) et Mise en page : une page déjà composée, dont
 * chaque élément (texte, forme, élément graphique) reste modifiable.
 */
export interface DesignTemplate {
  id: string
  label: string
  mode: DesignMode
  width: number
  height: number
  build: (p: Project) => void
}

const px = (mm: number) => Math.round((mm / 25.4) * 96)

/** Fond (préréglage de Motio) ; la couleur du document suit, pour que les textes restent lisibles. */
function background(p: Project, presetId: string): void {
  p.background = BACKGROUND_PRESETS.find((b) => b.id === presetId)?.props.color1 ?? p.background
  p.layers.push(createBackground(p, presetId))
}

function text(p: Project, style: string, x: number, y: number, value: string, patch: Partial<TextLayer['props']> = {}, name?: string): TextLayer {
  const t = createText(p, style, { x, y }, value)
  Object.assign(t.props, patch)
  if (name) t.name = name
  p.layers.push(t)
  return t
}

/** Paragraphe dans une colonne de largeur fixe (retour à la ligne automatique). */
function block(p: Project, style: string, x: number, y: number, width: number, value: string, patch: Partial<TextLayer['props']> = {}, name?: string): TextLayer {
  const t = text(p, style, x, y, value, { autoWidth: false, ...patch }, name)
  t.transform.width = width
  return t
}

function sticker(p: Project, id: string, x: number, y: number, width: number, rotation = 0): Layer[] {
  const s = findSticker(id)
  if (!s) return []
  const h = (width * s.art.height) / s.art.width
  const layers = createVectorLayers(p, s.art, { box: { x: x - width / 2, y: y - h / 2, width, height: h }, start: 0, end: p.duration, prefix: s.label })
  for (const l of layers) l.transform.rotation = rotation
  p.layers.push(...layers)
  return layers
}

export const DESIGN_TEMPLATES: DesignTemplate[] = [
  // --- Logos -------------------------------------------------------------------
  {
    id: 'logo-badge',
    label: 'Badge rond',
    mode: 'vector',
    width: 1024,
    height: 1024,
    build(p) {
      const disc = createShape(p, 'ellipse', { x: 512, y: 512 })
      disc.transform.width = disc.transform.height = 780
      disc.props.fill = '#7c5cff'
      const ring = createShape(p, 'ellipse', { x: 512, y: 512 })
      ring.transform.width = ring.transform.height = 680
      Object.assign(ring.props, { fill: null, stroke: '#ffffff', strokeWidth: 12 })
      p.layers.push(disc, ring)
      text(p, 'impact', 512, 500, 'MARQUE', { color: '#ffffff', fontSize: 200 }, 'Nom')
      text(p, 'caption', 512, 640, 'DEPUIS 2026', { color: '#ffffff', fontSize: 44, highlight: null, letterSpacing: 8 }, 'Accroche')
      sticker(p, 'deco-sparkle', 512, 330, 110)
    },
  },
  {
    id: 'logo-monogram',
    label: 'Monogramme',
    mode: 'vector',
    width: 1024,
    height: 1024,
    build(p) {
      const tile = createShape(p, 'rect', { x: 512, y: 512 })
      tile.transform.width = tile.transform.height = 720
      Object.assign(tile.props, { fill: '#ff4d8d', radius: 170 })
      p.layers.push(tile)
      text(p, 'impact', 512, 520, 'AB', { color: '#ffffff', fontSize: 420, letterSpacing: -10 }, 'Initiales')
    },
  },
  {
    id: 'logo-icon-name',
    label: 'Icône + nom',
    mode: 'vector',
    width: 1600,
    height: 800,
    build(p) {
      const tile = createShape(p, 'rect', { x: 360, y: 400 })
      tile.transform.width = tile.transform.height = 330
      Object.assign(tile.props, { fill: '#7c5cff', radius: 80 })
      const icon = createIcon(p, 'rocket', 'Fusée', { x: 360, y: 400 })
      icon.transform.width = icon.transform.height = 210
      icon.props.color = '#ffffff'
      icon.props.strokeWidth = 1.8
      p.layers.push(tile, icon)
      text(p, 'title', 1030, 360, 'Votre marque', { fontSize: 120 }, 'Nom')
      text(p, 'subtitle', 1030, 470, 'Votre slogan ici', { fontSize: 56, color: '#5a6070' }, 'Slogan')
    },
  },
  {
    id: 'logo-shield',
    label: 'Écusson',
    mode: 'vector',
    width: 1024,
    height: 1024,
    build(p) {
      sticker(p, 'badge-shield', 512, 512, 640)
      text(p, 'impact', 512, 470, 'FC', { color: '#ffffff', fontSize: 300 }, 'Initiales')
      sticker(p, 'badge-star', 512, 690, 120)
    },
  },
  {
    id: 'logo-signature',
    label: 'Signature',
    mode: 'vector',
    width: 1600,
    height: 800,
    build(p) {
      text(p, 'handwritten', 800, 360, 'Camille', { fontSize: 300, color: '#101218' }, 'Signature')
      sticker(p, 'mark-underline', 800, 560, 880)
    },
  },
  {
    id: 'logo-stamp',
    label: 'Tampon',
    mode: 'vector',
    width: 1024,
    height: 1024,
    build(p) {
      sticker(p, 'badge-seal', 512, 512, 780, -8)
      const t = text(p, 'impact', 512, 520, 'TOP', { color: '#ffffff', fontSize: 260 }, 'Mot')
      t.transform.rotation = -8
    },
  },

  // --- Mises en page -----------------------------------------------------------
  {
    id: 'layout-card',
    label: 'Carte de visite',
    mode: 'layout',
    width: px(85),
    height: px(55),
    build(p) {
      const w = p.width
      const h = p.height
      const bar = createShape(p, 'rect', { x: 14, y: h / 2 })
      bar.transform.width = 28
      bar.transform.height = h
      Object.assign(bar.props, { fill: '#7c5cff', radius: 0 })
      p.layers.push(bar)
      text(p, 'title', w * 0.55, h * 0.3, 'Camille Martin', { fontSize: 30, align: 'left' }, 'Nom')
      text(p, 'subtitle', w * 0.55, h * 0.45, 'Monteuse vidéo', { fontSize: 15, color: '#7c5cff', fontWeight: 600 }, 'Métier')
      block(p, 'body', w * 0.55, h * 0.75, w * 0.8, 'camille@exemple.fr\n06 00 00 00 00\nexemple.fr', { fontSize: 11, color: '#3a3f4b', lineHeight: 1.5 }, 'Coordonnées')
    },
  },
  {
    id: 'layout-flyer',
    label: 'Flyer événement',
    mode: 'layout',
    width: px(148),
    height: px(210),
    build(p) {
      const u = unit(p)
      background(p, 'violet-pink')
      sticker(p, 'deco-confetti', p.width / 2, p.height * 0.15, p.width * 0.7)
      block(p, 'impact', p.width / 2, p.height * 0.4, p.width * 0.85, 'SOIRÉE JEUX', { fontSize: 150 * u, color: '#ffffff', align: 'center' }, 'Titre')
      text(p, 'label', p.width / 2, p.height * 0.6, 'Vendredi 12 juin · 19 h', { fontSize: 42 * u }, 'Date')
      text(p, 'subtitle', p.width / 2, p.height * 0.7, 'Salle des fêtes, Lyon', { color: '#ffffff', fontSize: 44 * u }, 'Lieu')
      const badge = sticker(p, 'badge-burst', p.width * 0.8, p.height * 0.86, p.width * 0.3, 12)
      if (badge.length) text(p, 'impact', p.width * 0.8, p.height * 0.86, 'GRATUIT', { fontSize: 40 * u, color: '#101218' }, 'Gratuit').transform.rotation = 12
    },
  },
  {
    id: 'layout-poster',
    label: 'Affiche',
    mode: 'layout',
    width: px(297),
    height: px(420),
    build(p) {
      const u = unit(p)
      background(p, 'midnight')
      sticker(p, 'deco-blobs', p.width * 0.72, p.height * 0.2, p.width * 0.55)
      block(p, 'neon', p.width / 2, p.height * 0.5, p.width * 0.9, 'CONCERT', { fontSize: 190 * u, align: 'center' }, 'Titre')
      text(p, 'subtitle', p.width / 2, p.height * 0.62, 'Les Lumières · en live', { color: '#ffffff', fontSize: 60 * u }, 'Artiste')
      text(p, 'label', p.width / 2, p.height * 0.86, '21 juin · 20 h 30', { fontSize: 50 * u }, 'Date')
    },
  },
  {
    id: 'layout-quote',
    label: 'Post citation',
    mode: 'layout',
    width: 1080,
    height: 1080,
    build(p) {
      background(p, 'peach')
      text(p, 'impact', 160, 230, '“', { fontSize: 320, color: '#ff4d8d' }, 'Guillemet')
      block(p, 'quote', 540, 520, 860, 'Le meilleur moment pour commencer, c’était hier. Le deuxième meilleur, c’est maintenant.', { fontSize: 64, color: '#101218' }, 'Citation')
      text(p, 'caption', 540, 820, '— Proverbe', { fontSize: 36, color: '#3a3f4b', highlight: null }, 'Auteur')
    },
  },
  {
    id: 'layout-thumbnail',
    label: 'Miniature vidéo',
    mode: 'layout',
    width: 1280,
    height: 720,
    build(p) {
      background(p, 'lava')
      block(p, 'impact', 470, 300, 820, 'JE TESTE TOUT !', { fontSize: 150, color: '#ffffff', align: 'left', outline: { color: '#101218', width: 10 } }, 'Titre')
      text(p, 'label', 330, 560, 'NOUVEAU', { fontSize: 50 }, 'Étiquette')
      sticker(p, 'face-wow', 1050, 330, 360)
      sticker(p, 'arrow-bold', 860, 560, 200, -20)
    },
  },
  {
    id: 'layout-story',
    label: 'Story annonce',
    mode: 'layout',
    width: 1080,
    height: 1920,
    build(p) {
      background(p, 'galaxy')
      sticker(p, 'deco-sparkles', 760, 420, 380)
      text(p, 'label', 540, 700, 'NOUVEAU', { fontSize: 56 }, 'Étiquette')
      block(p, 'title', 540, 900, 900, 'Le tuto est en ligne', { fontSize: 120, color: '#ffffff' }, 'Titre')
      sticker(p, 'arrow-down', 540, 1400, 300)
      text(p, 'subtitle', 540, 1680, 'Lien en bio', { color: '#ffffff', fontSize: 60 }, 'Appel')
    },
  },
  {
    id: 'layout-invite',
    label: 'Invitation',
    mode: 'layout',
    width: px(105),
    height: px(148),
    build(p) {
      const u = unit(p)
      background(p, 'cream')
      sticker(p, 'deco-hearts', p.width / 2, p.height * 0.2, p.width * 0.45)
      block(p, 'elegant', p.width / 2, p.height * 0.45, p.width * 0.85, 'Vous êtes invités', { fontSize: 110 * u, color: '#101218', align: 'center' }, 'Titre')
      text(p, 'subtitle', p.width / 2, p.height * 0.62, 'à fêter nos dix ans', { fontSize: 46 * u, color: '#6b4226' }, 'Occasion')
      block(p, 'body', p.width / 2, p.height * 0.8, p.width * 0.8, 'Samedi 4 juillet, 18 h\nJardin des Plantes', { fontSize: 38 * u, color: '#3a3f4b', align: 'center', lineHeight: 1.5 }, 'Infos')
    },
  },
]

/** Page d'un modèle, prête à l'emploi. */
export function templatePage(t: DesignTemplate): Project {
  const p = blankPage(t.width, t.height, 'Page 1')
  p.name = t.label
  t.build(p)
  return p
}
