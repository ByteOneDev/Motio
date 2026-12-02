import { FilePlus2, FolderOpen, Grid3x3, Image as ImageIcon, LayoutTemplate, PenTool, Save, X } from 'lucide-react'
import { useEffect, useId, useMemo, useState, type ReactNode } from 'react'
import { create } from 'zustand'
import { useBrand } from '@/ui/brand'
import { useProjectFonts } from '@/ui/fonts'
import { notify, Toasts } from '@/ui/toast'
import { VectorizeDialog } from '@/ui/vector/VectorizeDialog'
import { DesignStudio } from './design/DesignStudio'
import { deactivateDesign, FORMATS, loadDesign, newDesign, newDesignFromPage, serializeDesign, useDesign } from './design/designStore'
import { DESIGN_TEMPLATES, templatePage } from './design/templates'
import { blankLayer } from './pixel/pixelStore'
import { spriteUrl } from './pixel/PixelStudio'
import { SPRITES, spriteRgba } from './pixel/sprites'
import { Thumb } from '@/ui/Thumb'
import { pickImage } from './files'
import { newPhoto, openPhoto, usePhoto } from './photo/photoStore'
import { PhotoStudio } from './photo/PhotoStudio'
import { loadPixel, serializePixel, usePixel, type PixelFile } from './pixel/pixelStore'
import { PixelStudio } from './pixel/PixelStudio'

export type Studio = 'vector' | 'photo' | 'pixel' | 'layout'

const STUDIOS: { id: Studio; label: string; hint: string; icon: ReactNode }[] = [
  { id: 'vector', label: 'Vecteur', hint: 'Logos et illustrations nets à toutes les tailles', icon: <PenTool size={15} /> },
  { id: 'photo', label: 'Photo', hint: 'Retouche : lumière, couleurs, recadrage, pinceau', icon: <ImageIcon size={15} /> },
  { id: 'pixel', label: 'Pixel art', hint: 'Dessin pixel par pixel sur une grille', icon: <Grid3x3 size={15} /> },
  { id: 'layout', label: 'Mise en page', hint: 'Affiches, flyers, cartes, documents multipages', icon: <LayoutTemplate size={15} /> },
]

export const useApp = create<{ studio: Studio; paths: Partial<Record<Studio, string>>; newOpen: boolean }>()(() => ({ studio: 'vector', paths: {}, newOpen: false }))

function docName(studio: Studio): string {
  if (studio === 'pixel') return usePixel.getState().name
  if (studio === 'photo') return usePhoto.getState().name
  return useDesign.getState().docs[studio].name
}

// --- Fichiers .grafio ---------------------------------------------------------------

function canvasDataUrl(c: HTMLCanvasElement | null): string | null {
  return c ? c.toDataURL('image/png') : null
}

async function serialize(studio: Studio): Promise<string> {
  let data: unknown
  if (studio === 'pixel') data = serializePixel()
  else if (studio === 'photo') {
    const s = usePhoto.getState()
    data = { base: canvasDataUrl(s.base), paint: canvasDataUrl(s.paint), adjust: s.adjust }
  } else data = serializeDesign(studio)
  return JSON.stringify({ format: 'grafio', version: 1, studio, name: docName(studio), data })
}

async function loadCanvas(src: string): Promise<HTMLCanvasElement> {
  const img = new Image()
  img.src = src
  await img.decode()
  const c = document.createElement('canvas')
  c.width = img.naturalWidth
  c.height = img.naturalHeight
  c.getContext('2d')!.drawImage(img, 0, 0)
  return c
}

async function load(text: string, path: string | null): Promise<void> {
  const raw = JSON.parse(text) as { format?: string; studio?: Studio; name?: string; data?: unknown }
  if (raw.format !== 'grafio' || !raw.studio || !STUDIOS.some((s) => s.id === raw.studio)) throw new Error('Ce fichier n’est pas un document Grafio.')
  const name = raw.name ?? 'Sans titre'
  if (raw.studio === 'pixel') loadPixel(raw.data as PixelFile, name)
  else if (raw.studio === 'photo') {
    const d = raw.data as { base: string; paint: string; adjust: ReturnType<typeof usePhoto.getState>['adjust'] }
    usePhoto.setState({ name, base: await loadCanvas(d.base), paint: await loadCanvas(d.paint), adjust: d.adjust, past: [], future: [], dirty: false, version: usePhoto.getState().version + 1 })
  } else loadDesign(raw.studio, raw.data)
  useApp.setState({ studio: raw.studio, paths: { ...useApp.getState().paths, [raw.studio]: path ?? undefined } })
}

export async function openDocument(): Promise<void> {
  try {
    const api = window.grafio
    if (api) {
      const f = await api.openFile()
      if (f) await load(f.data, f.path)
      return
    }
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = '.grafio'
    input.onchange = async () => {
      const f = input.files?.[0]
      if (f) await load(await f.text(), null).catch((e) => notify(String(e instanceof Error ? e.message : e), 'error'))
    }
    input.click()
  } catch (e) {
    notify(e instanceof Error ? e.message : String(e), 'error')
  }
}

export async function saveDocument(saveAs = false): Promise<void> {
  const { studio, paths } = useApp.getState()
  if (studio === 'photo' && !usePhoto.getState().base) return notify('Aucune photo ouverte.')
  try {
    const data = await serialize(studio)
    const api = window.grafio
    if (api) {
      const path = await api.saveFile(data, saveAs ? null : (paths[studio] ?? null), docName(studio))
      if (!path) return
      useApp.setState({ paths: { ...paths, [studio]: path } })
      if (studio === 'pixel') usePixel.setState({ dirty: false })
      if (studio === 'photo') usePhoto.setState({ dirty: false })
      notify('Document enregistré')
      return
    }
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([data], { type: 'application/json' }))
    a.download = `${docName(studio)}.grafio`
    a.click()
  } catch (e) {
    notify(`Échec de l’enregistrement : ${String(e)}`, 'error')
  }
}

// --- Application -------------------------------------------------------------------

export function App() {
  useProjectFonts()
  const studio = useApp((s) => s.studio)
  const newOpen = useApp((s) => s.newOpen)
  const isMac = window.grafio?.platform === 'darwin'

  useEffect(() => void useBrand.getState().load(), [])
  useEffect(() => {
    if (studio !== 'vector' && studio !== 'layout') deactivateDesign()
    const title = `${docName(studio)} · ${STUDIOS.find((s) => s.id === studio)!.label}`
    document.title = `${title} · Grafio`
    window.grafio?.setTitle(title, false)
  }, [studio])

  useEffect(() => {
    const off = window.grafio?.onMenu((c) => {
      if (c === 'new') useApp.setState({ newOpen: true })
      else if (c === 'open') openDocument()
      else if (c === 'save') saveDocument()
      else if (c === 'saveAs') saveDocument(true)
    })
    const key = (e: KeyboardEvent) => {
      if (window.grafio || !(e.metaKey || e.ctrlKey)) return
      const k = e.key.toLowerCase()
      if (k === 's') (e.preventDefault(), saveDocument(e.shiftKey))
      else if (k === 'o') (e.preventDefault(), openDocument())
    }
    window.addEventListener('keydown', key)
    return () => (off?.(), window.removeEventListener('keydown', key))
  }, [])

  return (
    <div className="flex h-full flex-col">
      <header className={`flex h-11 shrink-0 items-center gap-3 border-b border-ui-line bg-ui-panel pr-3 [-webkit-app-region:drag] ${isMac ? 'pl-[84px]' : 'pl-3'}`}>
        <span className="flex items-center gap-1.5 text-[13px] font-bold tracking-tight">
          <GrafioLogo /> Grafio
        </span>
        <div className="flex items-center gap-0.5 [-webkit-app-region:no-drag]">
          <IconBtn title="Nouveau (⌘N)" onClick={() => useApp.setState({ newOpen: true })}>
            <FilePlus2 size={15} />
          </IconBtn>
          <IconBtn title="Ouvrir… (⌘O)" onClick={openDocument}>
            <FolderOpen size={15} />
          </IconBtn>
          <IconBtn title="Enregistrer (⌘S)" onClick={() => saveDocument()}>
            <Save size={15} />
          </IconBtn>
        </div>
        {/* Les studios, comme les « personas » d'Affinity : un même logiciel, quatre ateliers. */}
        <nav className="mx-auto flex items-center gap-1 rounded-lg bg-ui-raised p-0.5 [-webkit-app-region:no-drag]">
          {STUDIOS.map((s) => (
            <button
              key={s.id}
              type="button"
              title={s.hint}
              onClick={() => useApp.setState({ studio: s.id })}
              className={`flex h-7 items-center gap-1.5 rounded-md px-3 text-[12px] ${studio === s.id ? 'bg-accent text-white' : 'text-ui-muted hover:text-ui-text'}`}
            >
              {s.icon}
              {s.label}
            </button>
          ))}
        </nav>
        <span className="w-[86px]" />
      </header>
      <main className="flex min-h-0 flex-1">
        {studio === 'vector' && <DesignStudio key="vector" mode="vector" />}
        {studio === 'layout' && <DesignStudio key="layout" mode="layout" />}
        {studio === 'photo' && <PhotoStudio />}
        {studio === 'pixel' && <PixelStudio />}
      </main>
      {newOpen && <NewDialog onClose={() => useApp.setState({ newOpen: false })} />}
      <VectorizeDialog />
      <Toasts />
    </div>
  )
}

function IconBtn({ title, onClick, children }: { title: string; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" title={title} onClick={onClick} className="flex h-7 w-7 items-center justify-center rounded text-ui-muted hover:bg-ui-hover hover:text-ui-text">
      {children}
    </button>
  )
}

const PIXEL_SIZES = [8, 16, 24, 32, 48, 64, 128, 256]

/** Nouveau document dans le studio choisi. */
function NewDialog({ onClose }: { onClose: () => void }) {
  const [studio, setStudio] = useState<Studio>(useApp.getState().studio)
  const [w, setW] = useState(32)
  const [h, setH] = useState(32)
  const [pw, setPw] = useState(1920)
  const [ph, setPh] = useState(1080)
  const go = (fn: () => void | Promise<void>) => async () => {
    await fn()
    useApp.setState({ studio, paths: { ...useApp.getState().paths, [studio]: undefined } })
    onClose()
  }
  const clamp = (v: number, max: number) => Math.min(max, Math.max(1, Math.round(v) || 1))
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="flex w-[640px] max-w-[calc(100vw-32px)] flex-col rounded-xl border border-ui-line bg-ui-panel shadow-2xl">
        <header className="flex items-center justify-between border-b border-ui-line px-4 py-3">
          <h2 className="text-[14px] font-semibold">Nouveau</h2>
          <button type="button" onClick={onClose} className="rounded p-1 text-ui-muted hover:bg-ui-hover">
            <X size={16} />
          </button>
        </header>
        <div className="grid grid-cols-4 gap-1 border-b border-ui-line p-2">
          {STUDIOS.map((s) => (
            <button key={s.id} type="button" onClick={() => setStudio(s.id)} className={`flex flex-col items-center gap-1 rounded-md py-2 text-[12px] ${studio === s.id ? 'bg-accent-soft text-ui-text ring-1 ring-accent' : 'text-ui-muted hover:bg-ui-hover'}`}>
              {s.icon}
              {s.label}
            </button>
          ))}
        </div>
        <div className="max-h-[60vh] overflow-y-auto p-4">
          {(studio === 'vector' || studio === 'layout') && <TemplateGrid mode={studio} onPick={(t) => go(() => newDesignFromPage(studio, templatePage(t), t.label))()} />}
          {(studio === 'vector' || studio === 'layout') && (
            <div className="grid grid-cols-3 gap-2">
              <h3 className="col-span-3 text-[11px] font-semibold uppercase tracking-wide text-ui-faint">Page vierge</h3>
              {FORMATS[studio].map((f) => (
                <button key={f.id} type="button" onClick={go(() => newDesign(studio, f))} className="flex flex-col items-start rounded-lg bg-ui-raised px-3 py-2.5 text-left hover:ring-1 hover:ring-accent">
                  <span className="text-[12px] text-ui-text">{f.label}</span>
                  <span className="text-[10px] text-ui-faint">{f.mm ? `${f.mm[0]} × ${f.mm[1]} mm` : `${f.width} × ${f.height} px`}</span>
                </button>
              ))}
            </div>
          )}
          {studio === 'pixel' && (
            <div className="flex flex-col gap-3">
              <h3 className="text-[11px] font-semibold uppercase tracking-wide text-ui-faint">Partir d’un sprite (16 × 16)</h3>
              <div className="grid grid-cols-8 gap-2">
                {SPRITES.map((sp) => (
                  <button
                    key={sp.id}
                    type="button"
                    title={sp.label}
                    onClick={go(() => usePixel.getState().reset(16, 16, sp.label, [{ ...blankLayer(16, 16, sp.label), data: spriteRgba(sp) }]))}
                    className="flex aspect-square items-center justify-center rounded-lg bg-[repeating-conic-gradient(#2a2e38_0_25%,#1f222b_0_50%)] bg-[length:8px_8px] p-1.5 hover:ring-1 hover:ring-accent"
                  >
                    <img src={spriteUrl(sp.id)} alt={sp.label} className="h-full w-full [image-rendering:pixelated]" />
                  </button>
                ))}
              </div>
              <h3 className="text-[11px] font-semibold uppercase tracking-wide text-ui-faint">Toile vide</h3>
              <div className="grid grid-cols-4 gap-2">
                {PIXEL_SIZES.map((n) => (
                  <button key={n} type="button" onClick={go(() => usePixel.getState().reset(n, n))} className="rounded-lg bg-ui-raised py-3 text-[13px] text-ui-text hover:ring-1 hover:ring-accent">
                    {n} × {n}
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-2 text-[12px] text-ui-muted">
                Sur mesure (1 à 512) :
                <input type="number" value={w} onChange={(e) => setW(clamp(Number(e.target.value), 512))} className="h-8 w-20 rounded bg-ui-raised px-2 text-ui-text outline-none" />×
                <input type="number" value={h} onChange={(e) => setH(clamp(Number(e.target.value), 512))} className="h-8 w-20 rounded bg-ui-raised px-2 text-ui-text outline-none" />
                <button type="button" onClick={go(() => usePixel.getState().reset(w, h))} className="h-8 rounded-md bg-accent px-3 font-medium text-white">
                  Créer
                </button>
              </div>
            </div>
          )}
          {studio === 'photo' && (
            <div className="flex flex-col gap-3">
              <button
                type="button"
                onClick={async () => {
                  const f = await pickImage('image/png,image/jpeg,image/webp,image/gif')
                  if (f) await go(() => openPhoto(f.src, f.name))()
                }}
                className="h-10 rounded-lg bg-accent text-[13px] font-medium text-white"
              >
                Ouvrir une photo…
              </button>
              <div className="flex items-center gap-2 text-[12px] text-ui-muted">
                Toile vierge :
                <input type="number" value={pw} onChange={(e) => setPw(clamp(Number(e.target.value), 8000))} className="h-8 w-20 rounded bg-ui-raised px-2 text-ui-text outline-none" />×
                <input type="number" value={ph} onChange={(e) => setPh(clamp(Number(e.target.value), 8000))} className="h-8 w-20 rounded bg-ui-raised px-2 text-ui-text outline-none" />
                <button type="button" onClick={go(() => newPhoto(pw, ph, '#ffffff'))} className="h-8 rounded-md bg-ui-raised px-3 text-ui-text hover:bg-ui-hover">
                  Fond blanc
                </button>
                <button type="button" onClick={go(() => newPhoto(pw, ph, null))} className="h-8 rounded-md bg-ui-raised px-3 text-ui-text hover:bg-ui-hover">
                  Transparent
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

/** Modèles (logos ou mises en page) avec leur aperçu. */
function TemplateGrid({ mode, onPick }: { mode: 'vector' | 'layout'; onPick: (t: (typeof DESIGN_TEMPLATES)[number]) => void }) {
  const list = useMemo(() => DESIGN_TEMPLATES.filter((t) => t.mode === mode).map((t) => ({ t, page: templatePage(t) })), [mode])
  return (
    <div className="mb-4 flex flex-col gap-2">
      <h3 className="text-[11px] font-semibold uppercase tracking-wide text-ui-faint">Modèles</h3>
      <div className="grid grid-cols-4 gap-2">
        {list.map(({ t, page }) => (
          <button key={t.id} type="button" onClick={() => onPick(t)} className="flex flex-col gap-1 rounded-lg bg-ui-raised p-1.5 text-left hover:ring-1 hover:ring-accent">
            <span className="flex aspect-square items-center justify-center overflow-hidden rounded bg-[#e9eaee]">
              <span className="block max-h-full max-w-full" style={{ aspectRatio: `${page.width} / ${page.height}`, height: page.height >= page.width ? '100%' : undefined, width: page.width > page.height ? '100%' : undefined }}>
                <Thumb natural project={page} time={0} />
              </span>
            </span>
            <span className="truncate px-0.5 text-[11px] text-ui-text">{t.label}</span>
          </button>
        ))}
      </div>
    </div>
  )
}

export function GrafioLogo({ size = 18 }: { size?: number }) {
  const id = useId()
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden>
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#ff4d8d" />
          <stop offset="1" stopColor="#ffd60a" />
        </linearGradient>
      </defs>
      <rect width="64" height="64" rx="15" fill={`url(#${id})`} />
      <path d="M16 46 C24 20, 40 20, 48 46" fill="none" stroke="#fff" strokeWidth="6" strokeLinecap="round" />
      <rect x="12" y="42" width="9" height="9" rx="2" fill="#fff" />
      <rect x="43" y="42" width="9" height="9" rx="2" fill="#7c5cff" />
    </svg>
  )
}
