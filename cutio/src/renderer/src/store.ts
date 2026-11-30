import { create } from 'zustand'
import { useEditor } from '@/store/editor'
import { compile, editDuration, emptyEdit, type Edit, type FreeClip, type MainClip, type TitleClip, type TrackId } from './model'

export type Page = 'media' | 'edit' | 'sound' | 'export'

export interface Selection {
  track: TrackId
  ids: string[]
}

type Clipboard = { track: 'main'; items: MainClip[] } | { track: 'titles'; items: TitleClip[] } | { track: 'overlays' | 'music' | 'voice'; items: FreeClip[] }

interface CutioState {
  edit: Edit
  filePath: string | null
  /** Montage tel qu'enregistré (pour savoir s'il y a des modifications). */
  saved: Edit | null
  page: Page
  selection: Selection | null
  clipboard: Clipboard | null
  /** Points d'entrée et de sortie du montage (export d'un extrait). */
  range: { in: number | null; out: number | null }
  /** Zoom horizontal de la timeline, en pixels par seconde. */
  pps: number
  past: { label: string; edit: Edit }[]
  future: { label: string; edit: Edit }[]
  /** Glisser en cours : l'état de départ, pour une seule entrée d'historique. */
  gesture: Edit | null

  setPage: (page: Page) => void
  /** Modifie le montage et l'ajoute à l'historique. */
  apply: (label: string, fn: (edit: Edit) => Edit) => void
  /** Pendant un glisser : modification sans historique, validée par `endGesture`. */
  beginGesture: () => void
  preview: (edit: Edit) => void
  endGesture: (label: string) => void
  undo: () => void
  redo: () => void
  select: (selection: Selection | null) => void
  setClipboard: (clipboard: Clipboard | null) => void
  setRange: (range: Partial<CutioState['range']>) => void
  setPps: (pps: number) => void
  load: (edit: Edit, filePath: string | null, saved?: boolean) => void
  markSaved: (filePath: string | null) => void
}

const HISTORY = 200

export const useCutio = create<CutioState>()((set, get) => ({
  edit: emptyEdit(),
  filePath: null,
  saved: null,
  page: 'media',
  selection: null,
  clipboard: null,
  range: { in: null, out: null },
  pps: 60,
  past: [],
  future: [],
  gesture: null,

  setPage: (page) => {
    useEditor.getState().pause()
    set({ page })
  },
  apply(label, fn) {
    const { edit, past } = get()
    const next = fn(edit)
    if (next === edit) return
    set({ edit: next, past: [...past, { label, edit }].slice(-HISTORY), future: [] })
  },
  beginGesture: () => set({ gesture: get().edit }),
  preview: (edit) => set({ edit }),
  endGesture(label) {
    const { gesture, edit, past } = get()
    set({ gesture: null })
    if (!gesture || gesture === edit) return
    set({ past: [...past, { label, edit: gesture }].slice(-HISTORY), future: [] })
  },
  undo() {
    const { past, future, edit } = get()
    const entry = past.at(-1)
    if (!entry) return
    set({ edit: entry.edit, past: past.slice(0, -1), future: [...future, { label: entry.label, edit }], selection: null })
  },
  redo() {
    const { past, future, edit } = get()
    const entry = future.at(-1)
    if (!entry) return
    set({ edit: entry.edit, future: future.slice(0, -1), past: [...past, { label: entry.label, edit }], selection: null })
  },
  select: (selection) => set({ selection }),
  setClipboard: (clipboard) => set({ clipboard }),
  setRange: (range) => set({ range: { ...get().range, ...range } }),
  setPps: (pps) => set({ pps: Math.min(400, Math.max(4, pps)) }),
  load(edit, filePath, saved = true) {
    useEditor.getState().pause()
    set({ edit, filePath, saved: saved ? edit : null, selection: null, past: [], future: [], range: { in: null, out: null } })
    useEditor.getState().setTime(0)
  },
  markSaved: (filePath) => set({ filePath, saved: get().edit }),
}))

export const useIsDirty = () => useCutio((s) => s.edit !== s.saved)

/** Le projet Motio compilé suit le montage : la lecture, le son et l'export passent par lui. */
let compiled = compile(useCutio.getState().edit)
useEditor.setState({ project: compiled, savedProject: compiled, time: 0 })
useCutio.subscribe((s, prev) => {
  if (s.edit === prev.edit) return
  compiled = compile(s.edit)
  const time = useEditor.getState().time
  useEditor.setState({ project: compiled, savedProject: compiled })
  // La tête de lecture reste dans le montage.
  if (time > editDuration(s.edit)) useEditor.getState().setTime(editDuration(s.edit))
})

export function compiledProject() {
  return compiled
}

/** Sélection d'un seul clip, avec sa piste. */
export function selectedClip(s: Pick<CutioState, 'edit' | 'selection'>): { track: TrackId; clip: MainClip | FreeClip | TitleClip } | null {
  const sel = s.selection
  if (!sel || sel.ids.length !== 1) return null
  const list: (MainClip | FreeClip | TitleClip)[] = s.edit[sel.track]
  const clip = list.find((c) => c.id === sel.ids[0])
  return clip ? { track: sel.track, clip } : null
}
