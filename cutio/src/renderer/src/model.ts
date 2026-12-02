import { z } from 'zod'
import { createAudioLayer, createInOut, createText, DEFAULT_PALETTE, generatedAsset } from '@/model/factories'
import { ZoomSchema, type Asset, type InOutPreset, type Layer, type MediaLayer, type Project, type Zoom } from '@/model/schema'

/**
 * Modèle d'un montage Cutio.
 *
 * - Piste « Vidéo » : magnétique, les clips s'enchaînent sans trou. Couper, supprimer ou
 *   raccourcir un clip décale automatiquement la suite (comme dans Filmora ou iMovie).
 * - Pistes libres : titres, incrustations (logo, image dans l'image), musique, voix off.
 *
 * Pour l'aperçu et l'export, le montage est compilé en projet Motio (`compile`) : Cutio
 * réutilise ainsi le moteur de rendu, le mixage du son et l'encodeur de Motio.
 */

export const MediaItemSchema = z.object({
  id: z.string(),
  kind: z.enum(['video', 'image', 'audio']),
  name: z.string(),
  /** URL lisible par le moteur (fichier local, blob, ou URL data pour les images). */
  src: z.string(),
  /** Chemin sur le disque (application de bureau) : sert à retrouver le fichier à la réouverture. */
  path: z.string().nullable(),
  width: z.number().positive(),
  height: z.number().positive(),
  duration: z.number().min(0),
  /** Son généré par la bibliothèque de Motio (musique, bruitage). */
  generated: z.string().nullable().default(null),
  /** Miniature (URL data JPEG). */
  thumb: z.string().nullable().default(null),
})

export const TRANSITIONS = ['none', 'fade', 'dip', 'slide', 'zoom', 'wipe', 'blur'] as const
export type TransitionKind = (typeof TRANSITIONS)[number]

export const TransitionSchema = z.object({ kind: z.enum(TRANSITIONS), duration: z.number().positive() })

const clipBase = {
  id: z.string(),
  mediaId: z.string(),
  /** Partie de la source utilisée, en secondes. */
  in: z.number().min(0),
  out: z.number().positive(),
  volume: z.number().min(0).max(2).default(1),
}

/** Clip de la piste vidéo principale. Sa position découle de l'ordre (piste magnétique). */
export const MainClipSchema = z.object({
  ...clipBase,
  /** Transition avec le clip précédent. */
  transition: TransitionSchema.nullable().default(null),
  zooms: z.array(ZoomSchema).default([]),
})

/** Clip libre (incrustation, musique, voix off). */
export const FreeClipSchema = z.object({
  ...clipBase,
  start: z.number().min(0),
  fadeIn: z.number().min(0).default(0),
  fadeOut: z.number().min(0).default(0),
  /** Incrustation : position (centre, en fraction du cadre) et largeur (fraction du cadre). */
  x: z.number().default(0.5),
  y: z.number().default(0.5),
  size: z.number().positive().default(0.35),
})

export const TITLE_POSITIONS = ['top', 'center', 'bottom', 'lower-third'] as const

export const TitleClipSchema = z.object({
  id: z.string(),
  start: z.number().min(0),
  duration: z.number().positive(),
  text: z.string(),
  /** Style de texte de Motio (`TEXT_STYLES`). */
  style: z.string(),
  position: z.enum(TITLE_POSITIONS),
  animation: z.enum(['none', 'fade', 'pop', 'slide', 'typewriter']).default('fade'),
})

export const FORMATS = {
  landscape: { label: '16:9 paysage', width: 1920, height: 1080 },
  portrait: { label: '9:16 vertical', width: 1080, height: 1920 },
  square: { label: '1:1 carré', width: 1080, height: 1080 },
} as const
export type FormatId = keyof typeof FORMATS

export const EditSchema = z.object({
  format: z.literal('cutio'),
  version: z.literal(1),
  name: z.string(),
  aspect: z.enum(['landscape', 'portrait', 'square']),
  fps: z.number().positive(),
  media: z.array(MediaItemSchema),
  main: z.array(MainClipSchema),
  titles: z.array(TitleClipSchema),
  overlays: z.array(FreeClipSchema),
  music: z.array(FreeClipSchema),
  voice: z.array(FreeClipSchema),
  /** Volume général de chaque piste et coupure du son. */
  mix: z.object({
    video: z.object({ volume: z.number().min(0).max(2), muted: z.boolean() }),
    music: z.object({ volume: z.number().min(0).max(2), muted: z.boolean() }),
    voice: z.object({ volume: z.number().min(0).max(2), muted: z.boolean() }),
  }),
})

export type MediaItem = z.infer<typeof MediaItemSchema>
export type Transition = z.infer<typeof TransitionSchema>
export type MainClip = z.infer<typeof MainClipSchema>
export type FreeClip = z.infer<typeof FreeClipSchema>
export type TitleClip = z.infer<typeof TitleClipSchema>
export type Edit = z.infer<typeof EditSchema>
export type FreeTrack = 'overlays' | 'music' | 'voice'
export type TrackId = 'main' | 'titles' | FreeTrack

export const newId = () => crypto.randomUUID()

export function emptyEdit(name = 'Sans titre', aspect: FormatId = 'landscape'): Edit {
  const track = { volume: 1, muted: false }
  return { format: 'cutio', version: 1, name, aspect, fps: 30, media: [], main: [], titles: [], overlays: [], music: [], voice: [], mix: { video: { ...track }, music: { ...track }, voice: { ...track } } }
}

export const IMAGE_DURATION = 4
export const DEFAULT_TRANSITION = 0.6

export const clipLength = (c: { in: number; out: number }) => Math.max(0, c.out - c.in)

/** Durée réelle d'une transition : jamais plus de la moitié des deux clips qu'elle relie. */
export function transitionLength(prev: MainClip | undefined, clip: MainClip): number {
  const t = clip.transition
  if (!prev || !t || t.kind === 'none') return 0
  return Math.max(0, Math.min(t.duration, clipLength(prev) / 2, clipLength(clip) / 2))
}

/** Les transitions par superposition font démarrer le clip avant la fin du précédent. */
const overlaps = (kind: TransitionKind) => kind !== 'none' && kind !== 'dip'

export interface PlacedClip {
  clip: MainClip
  index: number
  start: number
  end: number
}

/** Position de chaque clip de la piste magnétique. */
export function layoutMain(main: MainClip[]): PlacedClip[] {
  const out: PlacedClip[] = []
  let t = 0
  main.forEach((clip, index) => {
    const prev = main[index - 1]
    const d = transitionLength(prev, clip)
    const start = clip.transition && overlaps(clip.transition.kind) ? Math.max(0, t - d) : t
    const end = start + clipLength(clip)
    out.push({ clip, index, start, end })
    t = end
  })
  return out
}

export function editDuration(edit: Edit): number {
  const ends = [
    layoutMain(edit.main).at(-1)?.end ?? 0,
    ...edit.titles.map((t) => t.start + t.duration),
    ...[...edit.overlays, ...edit.music, ...edit.voice].map((c) => c.start + clipLength(c)),
  ]
  return Math.max(0, ...ends)
}

const PRESET: Record<Exclude<TransitionKind, 'none' | 'dip'>, InOutPreset> = { fade: 'fade', slide: 'slide', zoom: 'zoom', wipe: 'wipe', blur: 'blur' }

/** Calque média plein cadre, sans les habillages de Motio (arrondi, ombre). */
function mediaLayer(id: string, name: string, assetId: string, project: Project, start: number, end: number, videoStart: number, volume: number): MediaLayer {
  return {
    id,
    name,
    start,
    end,
    visible: true,
    locked: false,
    transform: { x: project.width / 2, y: project.height / 2, width: project.width, height: project.height, rotation: 0, opacity: 1, scale: 1 },
    animIn: null,
    animOut: null,
    emphasis: null,
    keyframes: {},
    type: 'media',
    props: { assetId, fit: 'contain', radius: 0, stroke: null, strokeWidth: 0, shadow: false, videoStart, volume, zooms: [] as Zoom[] },
  }
}

function toAsset(m: MediaItem, id = m.id): Asset {
  if (m.generated) return { ...generatedAsset(m.generated, m.name, m.duration), id }
  return { id, kind: m.kind, name: m.name, src: m.src, path: m.path, width: m.width, height: m.height, duration: m.duration, generated: null }
}

const TITLE_Y: Record<TitleClip['position'], number> = { top: 0.16, center: 0.5, bottom: 0.84, 'lower-third': 0.78 }

/**
 * Montage → projet Motio. Chaque clip vidéo reçoit sa propre ressource (même fichier) : deux
 * morceaux du même rush peuvent ainsi se chevaucher pendant une transition.
 */
export function compile(edit: Edit): Project {
  const f = FORMATS[edit.aspect]
  const duration = Math.max(1 / edit.fps, editDuration(edit))
  const project: Project = {
    version: 1,
    id: 'cutio',
    name: edit.name,
    width: f.width,
    height: f.height,
    fps: edit.fps,
    duration,
    background: '#000000',
    palette: [...DEFAULT_PALETTE],
    assets: [],
    layers: [],
  }
  const media = new Map(edit.media.map((m) => [m.id, m]))
  const gain = (track: keyof Edit['mix']) => (edit.mix[track].muted ? 0 : edit.mix[track].volume)

  // Piste principale, dans l'ordre : le clip suivant passe au-dessus pendant la transition.
  const placed = layoutMain(edit.main)
  const layers: MediaLayer[] = []
  for (const p of placed) {
    const m = media.get(p.clip.mediaId)
    if (!m || m.kind === 'audio') continue
    const assetId = `clip:${p.clip.id}`
    project.assets.push(toAsset(m, assetId))
    const layer = mediaLayer(p.clip.id, m.name, assetId, project, p.start, p.end, m.kind === 'video' ? p.clip.in : 0, p.clip.volume * gain('video'))
    layer.props.zooms = p.clip.zooms
    const t = p.clip.transition
    const d = transitionLength(edit.main[p.index - 1], p.clip)
    if (t && d > 0) {
      if (t.kind === 'dip') {
        // Fondu au noir : le précédent s'éteint, celui-ci s'allume.
        const prev = layers.at(-1)
        if (prev) prev.animOut = { ...createInOut('fade', prev, project, false), duration: d / 2, easing: 'easeIn' }
        layer.animIn = { ...createInOut('fade', layer, project, true), duration: d / 2, easing: 'easeOut' }
      } else if (t.kind !== 'none') {
        const preset = PRESET[t.kind]
        layer.animIn = { ...createInOut(preset, layer, project, true), duration: d, easing: 'ease', direction: 'left', distance: project.width }
      }
    }
    layers.push(layer)
  }
  project.layers.push(...layers)

  // Incrustations : images ou vidéos posées par-dessus.
  for (const c of edit.overlays) {
    const m = media.get(c.mediaId)
    if (!m || m.kind === 'audio') continue
    const assetId = `clip:${c.id}`
    project.assets.push(toAsset(m, assetId))
    const len = clipLength(c)
    const layer = mediaLayer(c.id, m.name, assetId, project, c.start, c.start + len, m.kind === 'video' ? c.in : 0, c.volume * gain('video'))
    const w = project.width * c.size
    layer.transform = { ...layer.transform, x: project.width * c.x, y: project.height * c.y, width: w, height: (w * m.height) / m.width }
    layer.props.radius = Math.round(Math.min(project.width, project.height) * 0.012)
    layer.props.shadow = true
    if (c.fadeIn > 0) layer.animIn = { ...createInOut('fade', layer, project, true), duration: c.fadeIn }
    if (c.fadeOut > 0) layer.animOut = { ...createInOut('fade', layer, project, false), duration: c.fadeOut }
    project.layers.push(layer)
  }

  // Titres.
  for (const t of edit.titles) {
    const layer = createText(project, t.style, { x: project.width / 2, y: project.height * TITLE_Y[t.position] }, t.text)
    layer.id = t.id
    layer.start = t.start
    layer.end = t.start + t.duration
    layer.transform.width = Math.min(layer.transform.width, project.width * 0.9)
    if (t.animation !== 'none') {
      layer.animIn = createInOut(t.animation, layer, project, true)
      layer.animOut = createInOut('fade', layer, project, false)
    }
    project.layers.push(layer)
  }

  // Musique et voix off.
  for (const track of ['music', 'voice'] as const) {
    for (const c of edit[track]) {
      const m = media.get(c.mediaId)
      if (!m) continue
      if (!project.assets.some((a) => a.id === m.id)) project.assets.push(toAsset(m))
      const layer = createAudioLayer(project, project.assets.find((a) => a.id === m.id)!, c.start)
      layer.id = c.id
      layer.end = c.start + clipLength(c)
      layer.props = { ...layer.props, sourceStart: c.in, volume: c.volume * gain(track), fadeIn: c.fadeIn, fadeOut: c.fadeOut, loop: false }
      project.layers.push(layer as Layer)
    }
  }
  return project
}

// --- Opérations de montage (pures : elles renvoient un nouveau montage) -------------------

/** Clip de la piste principale sous l'instant `time`. */
export function mainClipAt(edit: Edit, time: number): PlacedClip | null {
  const placed = layoutMain(edit.main)
  for (let i = placed.length - 1; i >= 0; i--) if (time >= placed[i].start && time < placed[i].end) return placed[i]
  return null
}

const MIN_CLIP = 0.1

/** Coupe le clip principal sous la tête de lecture en deux. */
export function splitMain(edit: Edit, time: number): { edit: Edit; leftId: string; rightId: string } | null {
  const hit = mainClipAt(edit, time)
  if (!hit) return null
  const offset = time - hit.start
  if (offset < MIN_CLIP || hit.end - time < MIN_CLIP) return null
  const left: MainClip = { ...hit.clip, out: hit.clip.in + offset, zooms: hit.clip.zooms.filter((z) => z.at < offset) }
  const right: MainClip = {
    ...hit.clip,
    id: newId(),
    in: hit.clip.in + offset,
    transition: null,
    zooms: hit.clip.zooms.filter((z) => z.at >= offset).map((z) => ({ ...z, at: z.at - offset })),
  }
  const main = [...edit.main]
  main.splice(hit.index, 1, left, right)
  return { edit: { ...edit, main }, leftId: left.id, rightId: right.id }
}

/** Coupe un clip libre (titre, incrustation, son) sous la tête de lecture. */
export function splitFree(edit: Edit, track: FreeTrack | 'titles', id: string, time: number): Edit | null {
  if (track === 'titles') {
    const t = edit.titles.find((c) => c.id === id)
    if (!t || time - t.start < MIN_CLIP || t.start + t.duration - time < MIN_CLIP) return null
    const left = { ...t, duration: time - t.start }
    const right = { ...t, id: newId(), start: time, duration: t.start + t.duration - time }
    return { ...edit, titles: edit.titles.flatMap((c) => (c.id === id ? [left, right] : [c])) }
  }
  const c = edit[track].find((x) => x.id === id)
  if (!c) return null
  const offset = time - c.start
  if (offset < MIN_CLIP || clipLength(c) - offset < MIN_CLIP) return null
  const left = { ...c, out: c.in + offset, fadeOut: 0 }
  const right = { ...c, id: newId(), start: time, in: c.in + offset, fadeIn: 0 }
  return { ...edit, [track]: edit[track].flatMap((x) => (x.id === id ? [left, right] : [x])) }
}

/** Supprime des clips ; sur la piste principale, la suite se resserre. */
export function removeClips(edit: Edit, ids: string[]): Edit {
  const keep = <T extends { id: string }>(list: T[]) => list.filter((c) => !ids.includes(c.id))
  const main = keep(edit.main)
  // Un clip devenu premier n'a plus de transition d'entrée.
  if (main[0]?.transition) main[0] = { ...main[0], transition: null }
  return { ...edit, main, titles: keep(edit.titles), overlays: keep(edit.overlays), music: keep(edit.music), voice: keep(edit.voice) }
}

/** Média → clip principal (une image dure IMAGE_DURATION secondes). */
export function mainClipFor(m: MediaItem, range?: { in: number; out: number }): MainClip {
  const out = m.kind === 'image' ? IMAGE_DURATION : m.duration
  return { id: newId(), mediaId: m.id, in: range?.in ?? 0, out: range?.out ?? out, volume: 1, transition: null, zooms: [] }
}

export function freeClipFor(m: MediaItem, start: number, range?: { in: number; out: number }): FreeClip {
  const out = m.kind === 'image' ? IMAGE_DURATION : m.duration
  return { id: newId(), mediaId: m.id, in: range?.in ?? 0, out: range?.out ?? out, volume: 1, start, fadeIn: 0, fadeOut: 0, x: 0.78, y: 0.24, size: 0.3 }
}

/** Index d'insertion dans la piste principale pour un instant : après le clip qui le contient. */
export function insertionIndex(edit: Edit, time: number): number {
  const placed = layoutMain(edit.main)
  const hit = placed.findIndex((p) => time < p.end)
  if (hit < 0) return edit.main.length
  // Avant la moitié du clip : on insère avant lui.
  const p = placed[hit]
  return time < (p.start + p.end) / 2 ? hit : hit + 1
}

/** Les clips d'un média qui a disparu sont retirés (et un média inutilisé peut être supprimé). */
export function removeMedia(edit: Edit, mediaId: string): Edit {
  const ids = [...edit.main, ...edit.overlays, ...edit.music, ...edit.voice].filter((c) => c.mediaId === mediaId).map((c) => c.id)
  return { ...removeClips(edit, ids), media: edit.media.filter((m) => m.id !== mediaId) }
}

/** Texte d'un montage enregistré → montage validé (les champs récents prennent leur valeur par défaut). */
export function parseEdit(text: string): Edit {
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    throw new Error('Ce fichier n’est pas un montage Cutio lisible.')
  }
  const r = EditSchema.safeParse(raw)
  if (!r.success) throw new Error(`Montage invalide : ${r.error.issues[0]?.message ?? 'contenu inattendu'}.`)
  return r.data
}

/** Les vidéos et sons ne sont pas copiés dans le fichier : seul leur chemin est gardé (blob exclus). */
export function serializeEdit(edit: Edit): string {
  const media = edit.media.map((m) => (m.src.startsWith('blob:') ? { ...m, src: '' } : m))
  return JSON.stringify({ ...edit, media })
}
