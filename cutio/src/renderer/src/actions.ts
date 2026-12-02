import { useEffect } from 'react'
import { lastFrame, useEditor } from '@/store/editor'
import { notify } from '@/ui/toast'
import {
  clipLength,
  DEFAULT_TRANSITION,
  editDuration,
  emptyEdit,
  freeClipFor,
  insertionIndex,
  layoutMain,
  mainClipAt,
  mainClipFor,
  newId,
  parseEdit,
  removeClips,
  serializeEdit,
  splitFree,
  splitMain,
  type Edit,
  type FormatId,
  type FreeTrack,
  type MediaItem,
  type TitleClip,
  type TransitionKind,
} from './model'
import { stickerDataUrl, type Sticker } from '@/assets/stickers'
import { missingMedia, relinkMedia } from './media'
import { useCutio } from './store'

const api = () => window.cutio
const now = () => useEditor.getState().time

// --- Montage -------------------------------------------------------------------

/** Ajoute un média : vidéo et image sur la piste principale, son sur la piste musique. */
export function addMedia(m: MediaItem, where: 'end' | 'playhead' = 'end', range?: { in: number; out: number }): void {
  const s = useCutio.getState()
  if (m.kind === 'audio') return addFree('music', m, now(), range)
  const clip = mainClipFor(m, range)
  s.apply(`Ajouter ${m.name}`, (e) => {
    const main = [...e.main]
    main.splice(where === 'end' ? main.length : insertionIndex(e, now()), 0, clip)
    return { ...e, main }
  })
  s.select({ track: 'main', ids: [clip.id] })
}

export function addFree(track: FreeTrack, m: MediaItem, start: number, range?: { in: number; out: number }): void {
  const clip = freeClipFor(m, start, range)
  if (track !== 'overlays') Object.assign(clip, { x: 0.5, y: 0.5 })
  // Une musique s'arrête avec la vidéo (avec un fondu de sortie) au lieu d'allonger le montage.
  const videoEnd = layoutMain(useCutio.getState().edit.main).at(-1)?.end ?? 0
  if (track === 'music' && !range && videoEnd - start > 1 && clipLength(clip) > videoEnd - start) {
    clip.out = clip.in + (videoEnd - start)
    clip.fadeOut = Math.min(2, clipLength(clip) / 4)
  }
  useCutio.getState().apply(`Ajouter ${m.name}`, (e) => ({ ...e, [track]: [...e[track], clip] }))
  useCutio.getState().select({ track, ids: [clip.id] })
}

/** Élément graphique de la suite (flèche, bulle, badge…) posé en incrustation à la tête de lecture. */
export function addSticker(sticker: Sticker): void {
  const s = useCutio.getState()
  const src = stickerDataUrl(sticker)
  let m = s.edit.media.find((x) => x.src === src)
  if (!m) {
    m = { id: newId(), kind: 'image', name: sticker.label, src, path: null, width: sticker.art.width + 24, height: sticker.art.height + 24, duration: 0, generated: null, thumb: src }
    const item = m
    s.apply(`Ajouter ${sticker.label}`, (e) => ({ ...e, media: [...e.media, item] }))
  }
  const clip = { ...freeClipFor(m, now()), out: 3, x: 0.5, y: 0.45, size: 0.3, fadeIn: 0.25, fadeOut: 0.25 }
  useCutio.getState().apply(`Ajouter ${sticker.label}`, (e) => ({ ...e, overlays: [...e.overlays, clip] }))
  useCutio.getState().select({ track: 'overlays', ids: [clip.id] })
}

export function addTitle(style: string, text = 'Votre titre', position: TitleClip['position'] = 'center'): void {
  const t: TitleClip = { id: newId(), start: now(), duration: 3, text, style, position, animation: 'fade' }
  useCutio.getState().apply('Ajouter un titre', (e) => ({ ...e, titles: [...e.titles, t] }))
  useCutio.getState().select({ track: 'titles', ids: [t.id] })
}

/** Coupe à la tête de lecture : le clip sélectionné, sinon celui de la piste vidéo. */
export function splitAtPlayhead(): void {
  const s = useCutio.getState()
  const t = now()
  const sel = s.selection
  if (sel && sel.track !== 'main' && sel.ids.length === 1) {
    const next = splitFree(s.edit, sel.track, sel.ids[0], t)
    if (next) return s.apply('Couper', () => next)
  }
  const r = splitMain(s.edit, t)
  if (!r) return notify('Placez la tête de lecture sur un clip pour le couper.')
  s.apply('Couper', () => r.edit)
  s.select({ track: 'main', ids: [r.rightId] })
}

export function deleteSelection(): void {
  const s = useCutio.getState()
  if (!s.selection?.ids.length) return
  s.apply('Supprimer', (e) => removeClips(e, s.selection!.ids))
  s.select(null)
}

export function copySelection(cut = false): void {
  const s = useCutio.getState()
  const sel = s.selection
  if (!sel?.ids.length) return
  const items = (s.edit[sel.track] as { id: string }[]).filter((c) => sel.ids.includes(c.id))
  s.setClipboard({ track: sel.track, items } as never)
  if (cut) deleteSelection()
  notify(cut ? 'Coupé' : 'Copié')
}

/** Colle à la tête de lecture (sur la piste vidéo : entre deux clips). */
export function paste(): void {
  const s = useCutio.getState()
  const cb = s.clipboard
  if (!cb) return
  const fresh = cb.items.map((c) => ({ ...c, id: newId() }))
  const t = now()
  if (cb.track === 'main') {
    s.apply('Coller', (e) => {
      const main = [...e.main]
      main.splice(insertionIndex(e, t), 0, ...(fresh as Edit['main']))
      return { ...e, main }
    })
  } else {
    const first = Math.min(...cb.items.map((c) => c.start))
    const moved = fresh.map((c) => ({ ...c, start: t + ((c as { start: number }).start - first) }))
    s.apply('Coller', (e) => ({ ...e, [cb.track]: [...e[cb.track], ...moved] }))
  }
  s.select({ track: cb.track, ids: fresh.map((c) => c.id) })
}

export function duplicateSelection(): void {
  const s = useCutio.getState()
  const sel = s.selection
  if (!sel?.ids.length) return
  if (sel.track === 'main') {
    const copies: string[] = []
    s.apply('Dupliquer', (e) => ({
      ...e,
      main: e.main.flatMap((c) => {
        if (!sel.ids.includes(c.id)) return [c]
        const copy = { ...c, id: newId(), transition: null }
        copies.push(copy.id)
        return [c, copy]
      }),
    }))
    s.select({ track: 'main', ids: copies })
    return
  }
  s.setClipboard({ track: sel.track, items: (s.edit[sel.track] as { id: string }[]).filter((c) => sel.ids.includes(c.id)) } as never)
  const end = Math.max(...(s.edit[sel.track] as { id: string; start: number }[]).filter((c) => sel.ids.includes(c.id)).map((c) => ('duration' in c ? c.start + (c as TitleClip).duration : c.start + clipLength(c as never))))
  useEditor.getState().setTime(end)
  paste()
}

/** Transition sur la coupe d'un clip de la piste vidéo (celui sélectionné, ou sous la tête de lecture). */
export function setTransition(kind: TransitionKind, clipId?: string, duration = DEFAULT_TRANSITION): void {
  const s = useCutio.getState()
  const id = clipId ?? (s.selection?.track === 'main' ? s.selection.ids[0] : mainClipAt(s.edit, now())?.clip.id)
  const index = s.edit.main.findIndex((c) => c.id === id)
  if (index < 0) return notify('Sélectionnez un clip de la piste vidéo.')
  if (index === 0) return notify('Une transition se place entre deux clips : choisissez un clip qui en suit un autre.')
  s.apply('Transition', (e) => ({ ...e, main: e.main.map((c, i) => (i === index ? { ...c, transition: kind === 'none' ? null : { kind, duration } } : c)) }))
}

export function setAllTransitions(kind: TransitionKind, duration = DEFAULT_TRANSITION): void {
  useCutio.getState().apply('Transitions partout', (e) => ({ ...e, main: e.main.map((c, i) => (i === 0 || kind === 'none' ? { ...c, transition: null } : { ...c, transition: { kind, duration } })) }))
}

/** Ajoute un zoom au clip vidéo sous la tête de lecture, centré, de 2 s. */
export function addZoom(): string | null {
  const s = useCutio.getState()
  const t = now()
  const hit = mainClipAt(s.edit, t)
  if (!hit) {
    notify('Placez la tête de lecture sur un clip de la piste vidéo.')
    return null
  }
  const at = Math.max(0, Math.min(t - hit.start, clipLength(hit.clip) - 0.5))
  const zoom = { id: newId(), at, duration: Math.min(2.5, clipLength(hit.clip) - at), scale: 1.8, cx: 0.5, cy: 0.5, ramp: 0.4 }
  s.apply('Zoom', (e) => ({ ...e, main: e.main.map((c) => (c.id === hit.clip.id ? { ...c, zooms: [...c.zooms, zoom].sort((a, b) => a.at - b.at) } : c)) }))
  s.select({ track: 'main', ids: [hit.clip.id] })
  return zoom.id
}

/** Aller à la coupe précédente / suivante. */
export function jumpToCut(dir: 1 | -1): void {
  const t = now()
  const cuts = [0, ...layoutMain(useCutio.getState().edit.main).map((p) => p.end)]
  const target = dir > 0 ? cuts.find((c) => c > t + 1e-3) : [...cuts].reverse().find((c) => c < t - 1e-3)
  if (target !== undefined) useEditor.getState().setTime(target)
}

// --- Fichiers ----------------------------------------------------------------

function confirmDiscard(): boolean {
  const s = useCutio.getState()
  if (s.edit === s.saved || (s.edit.main.length === 0 && s.edit.media.length === 0)) return true
  return window.confirm(`Les modifications de « ${s.edit.name} » ne sont pas enregistrées. Continuer ?`)
}

export function newEdit(aspect: FormatId = 'landscape'): void {
  if (!confirmDiscard()) return
  useCutio.getState().load(emptyEdit('Sans titre', aspect), null, false)
  useCutio.getState().setPage('media')
}

function loadText(text: string, path: string | null): void {
  const edit = parseEdit(text)
  edit.media = relinkMedia(edit.media)
  useCutio.getState().load(edit, path)
  const missing = missingMedia(edit.media)
  if (missing.length) notify(`${missing.length} média(s) à réimporter (introuvables) : ${missing.map((m) => m.name).join(', ')}`, 'error')
}

export async function openEdit(): Promise<void> {
  if (!confirmDiscard()) return
  try {
    const motio = api()
    if (motio) {
      const file = await motio.openProject()
      if (file) loadText(file.data, file.path)
      return
    }
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = '.cutio'
    input.onchange = async () => {
      const f = input.files?.[0]
      if (f) loadText(await f.text(), null)
    }
    input.click()
  } catch (e) {
    notify(e instanceof Error ? e.message : String(e), 'error')
  }
}

export async function saveEdit(saveAs = false): Promise<void> {
  const s = useCutio.getState()
  const data = serializeEdit(s.edit)
  try {
    const motio = api()
    if (motio) {
      const path = await motio.saveProject(data, saveAs ? null : s.filePath, s.edit.name)
      if (!path) return
      s.markSaved(path)
      notify('Montage enregistré')
      return
    }
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([data], { type: 'application/json' }))
    a.download = `${s.edit.name}.cutio`
    a.click()
    s.markSaved(null)
  } catch (e) {
    notify(`Échec de l’enregistrement : ${String(e)}`, 'error')
  }
}

const LOCAL_KEY = 'cutio:autosave'

/** Restaure la dernière session au lancement, puis enregistre en continu (sauvegarde de secours). */
export function useAutosave(): void {
  useEffect(() => {
    let ready = false
    let timer: ReturnType<typeof setTimeout> | undefined
    const read = api() ? api()!.readAutosave() : Promise.resolve(localStorage.getItem(LOCAL_KEY))
    read
      .then((text) => {
        if (!text) return
        const edit = parseEdit(text)
        edit.media = relinkMedia(edit.media)
        useCutio.getState().load(edit, null, false)
      })
      .catch(() => {})
      .finally(() => (ready = true))
    const unsubscribe = useCutio.subscribe((s, prev) => {
      if (!ready || s.edit === prev.edit) return
      clearTimeout(timer)
      timer = setTimeout(() => {
        const data = serializeEdit(useCutio.getState().edit)
        if (api()) api()!.writeAutosave(data).catch(() => {})
        else {
          try {
            localStorage.setItem(LOCAL_KEY, data)
          } catch {
            // Trop lourd pour le navigateur (images) : ignoré.
          }
        }
      }, 1500)
    })
    return () => {
      clearTimeout(timer)
      unsubscribe()
    }
  }, [])
}

// --- Raccourcis ----------------------------------------------------------------

function editable(t: EventTarget | null): boolean {
  return t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement || t instanceof HTMLSelectElement || (t instanceof HTMLElement && t.isContentEditable)
}

export function useShortcuts(): void {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const s = useCutio.getState()
      const ed = useEditor.getState()
      const mod = e.metaKey || e.ctrlKey
      const key = e.key.toLowerCase()
      if (mod && !api()) {
        // Dans le navigateur, pas de menu natif : on gère les raccourcis de fichier ici.
        if (key === 's') return e.preventDefault(), void saveEdit(e.shiftKey)
        if (key === 'o') return e.preventDefault(), void openEdit()
        if (key === 'z') return e.preventDefault(), e.shiftKey ? s.redo() : s.undo()
      }
      if (editable(e.target) || s.page === 'export') return
      const frame = 1 / s.edit.fps
      if (key === ' ') {
        e.preventDefault()
        ed.togglePlay()
      } else if ((key === 's' && !mod) || (key === 'b' && mod) || (key === 'k' && mod)) {
        e.preventDefault()
        splitAtPlayhead()
      } else if (key === 'backspace' || key === 'delete') {
        e.preventDefault()
        deleteSelection()
      } else if (mod && key === 'c') copySelection()
      else if (mod && key === 'x') copySelection(true)
      else if (mod && key === 'v') paste()
      else if (mod && key === 'd') {
        e.preventDefault()
        duplicateSelection()
      } else if (key === 'arrowleft') {
        e.preventDefault()
        ed.setTime(ed.time - (e.shiftKey ? 1 : frame))
      } else if (key === 'arrowright') {
        e.preventDefault()
        ed.setTime(ed.time + (e.shiftKey ? 1 : frame))
      } else if (key === 'arrowup') {
        e.preventDefault()
        jumpToCut(-1)
      } else if (key === 'arrowdown') {
        e.preventDefault()
        jumpToCut(1)
      } else if (key === 'home') ed.setTime(0)
      else if (key === 'end') ed.setTime(lastFrame(ed.project))
      else if (key === 'i' && s.page !== 'media') s.setRange({ in: ed.time })
      else if (key === 'o' && s.page !== 'media') s.setRange({ out: Math.min(editDuration(s.edit), ed.time) })
      else if (key === 'escape') s.select(null)
      else if (key === '+' || key === '=') s.setPps(s.pps * 1.25)
      else if (key === '-') s.setPps(s.pps / 1.25)
    }
    window.addEventListener('keydown', onKey)
    const offMenu = api()?.onMenu((command) => {
      const s = useCutio.getState()
      if (command === 'new') newEdit()
      else if (command === 'open') openEdit()
      else if (command === 'save') saveEdit()
      else if (command === 'saveAs') saveEdit(true)
      else if (command === 'export') s.setPage('export')
      else if (command === 'undo') s.undo()
      else if (command === 'redo') s.redo()
    })
    return () => {
      window.removeEventListener('keydown', onKey)
      offMenu?.()
    }
  }, [])
}
