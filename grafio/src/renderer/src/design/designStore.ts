import { create } from 'zustand'
import { createEmptyProject } from '@/model/factories'
import { ProjectSchema, type Project } from '@/model/schema'
import { useEditor } from '@/store/editor'
import { useView } from '@/store/view'

/**
 * Studios Vecteur et Mise en page. Une page est un « projet » de Motio figé à l'instant 0 :
 * le canevas, l'inspecteur, les formes, textes, icônes, images et éléments vectoriels de Motio
 * servent tels quels. La page affichée est chargée dans le store de Motio.
 */

export type DesignMode = 'vector' | 'layout'

export interface DesignDoc {
  name: string
  pages: Project[]
  current: number
  /** Export sans fond (logos). */
  transparent: boolean
  /** Résolution d'impression pour les exports (points par pouce). */
  dpi: number
}

export interface PageFormat {
  id: string
  label: string
  width: number
  height: number
  /** Format d'impression (taille en millimètres affichée). */
  mm?: [number, number]
}

const px = (mm: number) => Math.round((mm / 25.4) * 96)
const print = (id: string, label: string, w: number, h: number): PageFormat => ({ id, label, width: px(w), height: px(h), mm: [w, h] })

export const FORMATS: Record<DesignMode, PageFormat[]> = {
  vector: [
    { id: 'logo', label: 'Logo carré', width: 1024, height: 1024 },
    { id: 'logo-wide', label: 'Logo horizontal', width: 1600, height: 800 },
    { id: 'icon', label: 'Icône d’application', width: 512, height: 512 },
    { id: 'favicon', label: 'Favicon', width: 256, height: 256 },
    { id: 'banner', label: 'Bannière', width: 1500, height: 500 },
    { id: 'avatar', label: 'Photo de profil', width: 800, height: 800 },
  ],
  layout: [
    print('a4', 'A4 portrait', 210, 297),
    print('a4-l', 'A4 paysage', 297, 210),
    print('a5', 'A5', 148, 210),
    print('a3', 'Affiche A3', 297, 420),
    print('a6', 'Flyer A6', 105, 148),
    print('card', 'Carte de visite', 85, 55),
    print('letter', 'Lettre US', 216, 279),
    { id: 'post', label: 'Post carré', width: 1080, height: 1080 },
    { id: 'story', label: 'Story verticale', width: 1080, height: 1920 },
    { id: 'thumb', label: 'Miniature vidéo', width: 1280, height: 720 },
    { id: 'slide', label: 'Diapositive 16:9', width: 1920, height: 1080 },
  ],
}

export function blankPage(width: number, height: number, name = 'Page 1'): Project {
  const p = createEmptyProject({ name, width, height, fps: 30, duration: 10 })
  p.background = '#ffffff'
  return p
}

function newDoc(mode: DesignMode): DesignDoc {
  const f = FORMATS[mode][0]
  return { name: mode === 'vector' ? 'Logo' : 'Mise en page', pages: [blankPage(f.width, f.height)], current: 0, transparent: mode === 'vector', dpi: mode === 'vector' ? 96 : 300 }
}

interface DesignState {
  docs: Record<DesignMode, DesignDoc>
  active: DesignMode | null
  setDoc: (mode: DesignMode, patch: Partial<DesignDoc>) => void
}

export const useDesign = create<DesignState>()((set, get) => ({
  docs: { vector: newDoc('vector'), layout: newDoc('layout') },
  active: null,
  setDoc: (mode, patch) => set({ docs: { ...get().docs, [mode]: { ...get().docs[mode], ...patch } } }),
}))

/** La page affichée suit les modifications faites dans le canevas. */
useEditor.subscribe((s, prev) => {
  const { active, docs, setDoc } = useDesign.getState()
  if (!active || s.project === prev.project) return
  const doc = docs[active]
  if (doc.pages[doc.current] === s.project) return
  setDoc(active, { pages: doc.pages.map((p, i) => (i === doc.current ? s.project : p)) })
})

function show(page: Project): void {
  useEditor.getState().loadProject(page, null)
  useView.getState().fitToScreen()
}

/** Affiche le document d'un studio (Vecteur ou Mise en page). */
export function activateDesign(mode: DesignMode): void {
  const st = useDesign.getState()
  if (st.active === mode) return
  useDesign.setState({ active: mode })
  const doc = useDesign.getState().docs[mode]
  show(doc.pages[doc.current])
}

export function deactivateDesign(): void {
  useDesign.setState({ active: null })
}

export function selectPage(index: number): void {
  const { active, docs, setDoc } = useDesign.getState()
  if (!active) return
  const doc = docs[active]
  if (index < 0 || index >= doc.pages.length || index === doc.current) return
  setDoc(active, { current: index })
  show(doc.pages[index])
}

export function addPage(duplicate = false): void {
  const { active, docs, setDoc } = useDesign.getState()
  if (!active) return
  const doc = docs[active]
  const cur = doc.pages[doc.current]
  const page = duplicate ? { ...structuredClone(cur), id: crypto.randomUUID(), name: `${cur.name} (copie)` } : blankPage(cur.width, cur.height, `Page ${doc.pages.length + 1}`)
  const pages = [...doc.pages]
  pages.splice(doc.current + 1, 0, page)
  setDoc(active, { pages, current: doc.current + 1 })
  show(page)
}

export function deletePage(index: number): void {
  const { active, docs, setDoc } = useDesign.getState()
  if (!active) return
  const doc = docs[active]
  if (doc.pages.length <= 1) return
  const pages = doc.pages.filter((_, i) => i !== index)
  const current = Math.min(doc.current >= index ? Math.max(0, doc.current - 1) : doc.current, pages.length - 1)
  setDoc(active, { pages, current })
  show(pages[current])
}

/** Change le format de toutes les pages (le contenu garde sa position relative). */
export function setPageSize(width: number, height: number): void {
  const { active, docs, setDoc } = useDesign.getState()
  if (!active) return
  const doc = docs[active]
  const resize = (p: Project): Project => {
    const kx = width / p.width
    const ky = height / p.height
    return { ...p, width, height, layers: p.layers.map((l) => ({ ...l, transform: { ...l.transform, x: l.transform.x * kx, y: l.transform.y * ky } })) }
  }
  const pages = doc.pages.map(resize)
  setDoc(active, { pages })
  show(pages[doc.current])
}

export function newDesign(mode: DesignMode, format: PageFormat, name?: string): void {
  const doc: DesignDoc = { ...newDoc(mode), name: name ?? (mode === 'vector' ? 'Logo' : 'Mise en page'), pages: [blankPage(format.width, format.height)] }
  useDesign.getState().setDoc(mode, doc)
  if (useDesign.getState().active === mode) show(doc.pages[0])
}

/** Nouveau document à partir d'une page déjà composée (modèle). */
export function newDesignFromPage(mode: DesignMode, page: Project, name: string): void {
  const doc: DesignDoc = { ...newDoc(mode), name, pages: [page] }
  useDesign.getState().setDoc(mode, doc)
  if (useDesign.getState().active === mode) show(page)
}

export function serializeDesign(mode: DesignMode): unknown {
  const d = useDesign.getState().docs[mode]
  // Les vidéos et sons n'ont pas leur place dans une image : seules les images sont gardées.
  return { ...d, pages: d.pages.map((p) => ({ ...p, assets: p.assets.filter((a) => a.kind === 'image') })) }
}

export function loadDesign(mode: DesignMode, raw: unknown): void {
  const r = raw as Partial<DesignDoc>
  if (!r || !Array.isArray(r.pages) || r.pages.length === 0) throw new Error('Document vide.')
  const pages = r.pages.map((p) => {
    const parsed = ProjectSchema.safeParse(p)
    if (!parsed.success) throw new Error(`Page invalide : ${parsed.error.issues[0]?.message}`)
    return parsed.data
  })
  const doc: DesignDoc = { name: String(r.name ?? 'Sans titre'), pages, current: Math.min(Number(r.current) || 0, pages.length - 1), transparent: !!r.transparent, dpi: Number(r.dpi) || 96 }
  useDesign.getState().setDoc(mode, doc)
  if (useDesign.getState().active === mode) show(pages[doc.current])
}
