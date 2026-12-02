import { Circle, Copy, Download, Eye, EyeOff, ImagePlus, Lock, MousePointer2, PenTool, Pencil, Plus, Square, Trash2, Type, Unlock, Wand2 } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { createShape, createText } from '@/model/factories'
import { useEditor } from '@/store/editor'
import { useView } from '@/store/view'
import { Viewport } from '@/ui/canvas/Viewport'
import { DesignModeContext } from '@/ui/inspector/designMode'
import { Inspector } from '@/ui/inspector/Inspector'
import { Library } from '@/ui/library/Library'
import { importFiles } from '@/ui/media'
import { Thumb } from '@/ui/Thumb'
import { notify } from '@/ui/toast'
import { useVectorize } from '@/ui/vector/vectorActions'
import { pickImage, saveExport } from '../files'
import { pagePng, pageRaster, pagesPdf, pageToSvg } from './designExport'
import { activateDesign, addPage, deletePage, FORMATS, selectPage, setPageSize, useDesign, type DesignMode } from './designStore'
import { PenOverlay, type PenStyle } from './PenOverlay'

type Tool = 'select' | 'pen' | 'pencil'

export function DesignStudio({ mode }: { mode: DesignMode }) {
  const [tool, setTool] = useState<Tool>('select')
  const [style, setStyle] = useState<PenStyle>({ fill: '#7c5cff', stroke: null, strokeWidth: 8 })
  const [side, setSide] = useState<'props' | 'layers'>('props')
  useEffect(() => activateDesign(mode), [mode])
  useDesignShortcuts(setTool)

  const add = (make: () => ReturnType<typeof createText> | ReturnType<typeof createShape>) => {
    useEditor.getState().addLayer(make())
    setTool('select')
  }
  const p = () => useEditor.getState().project

  const tools: { id: string; label: string; icon: ReactNode; active?: boolean; onClick: () => void }[] = [
    { id: 'select', label: 'Sélection (V)', icon: <MousePointer2 size={17} />, active: tool === 'select', onClick: () => setTool('select') },
    { id: 'pen', label: 'Plume (P) : points et courbes', icon: <PenTool size={17} />, active: tool === 'pen', onClick: () => setTool('pen') },
    { id: 'pencil', label: 'Crayon (N) : main levée', icon: <Pencil size={17} />, active: tool === 'pencil', onClick: () => setTool('pencil') },
    { id: 'text', label: 'Texte (T)', icon: <Type size={17} />, onClick: () => add(() => createText(p(), mode === 'vector' ? 'impact' : 'title')) },
    { id: 'rect', label: 'Rectangle (R)', icon: <Square size={17} />, onClick: () => add(() => createShape(p(), 'rect')) },
    { id: 'ellipse', label: 'Ellipse (E)', icon: <Circle size={17} />, onClick: () => add(() => createShape(p(), 'ellipse')) },
    {
      id: 'image',
      label: 'Importer une image ou un SVG (le SVG est découpé en éléments)',
      icon: <ImagePlus size={17} />,
      onClick: async () => {
        const f = await pickImage()
        if (f) await importFiles([f.file], undefined, true)
      },
    },
    {
      id: 'vectorize',
      label: 'Vectoriser une image : un logo net, découpé en formes',
      icon: <Wand2 size={17} />,
      onClick: async () => {
        const f = await pickImage('image/png,image/jpeg,image/webp,image/gif')
        if (f) useVectorize.getState().open({ source: { kind: 'raster', name: f.name, src: f.src }, target: { kind: 'insert' } })
      },
    },
  ]

  return (
    <div className={`grid min-h-0 flex-1 grid-cols-[52px_240px_1fr_288px] ${mode === 'layout' ? 'grid-rows-[40px_1fr_132px]' : 'grid-rows-[40px_1fr]'}`}>
      <TopBar mode={mode} style={style} setStyle={setStyle} tool={tool} />
      <nav className="row-span-2 flex flex-col items-center gap-1 border-r border-ui-line bg-ui-panel py-2">
        {tools.map((t, i) => (
          <div key={t.id} className="contents">
            {i === 3 && <div className="my-1 h-px w-7 bg-ui-line" />}
            {i === 6 && <div className="my-1 h-px w-7 bg-ui-line" />}
            <button type="button" title={t.label} onClick={t.onClick} className={`flex h-9 w-9 items-center justify-center rounded-md ${t.active ? 'bg-accent text-white' : 'text-ui-muted hover:bg-ui-hover hover:text-ui-text'}`}>
              {t.icon}
            </button>
          </div>
        ))}
      </nav>
      <Library className="row-span-2 border-r border-ui-line" tabs={['elements', 'backgrounds', 'media']} />
      {/* Le canevas de Motio prend toute la place de sa cellule. */}
      <div className="relative grid min-h-0 min-w-0 grid-cols-1 grid-rows-1">
        <Viewport />
        {tool !== 'select' && <PenOverlay tool={tool} style={style} onDone={() => tool === 'pen' && setTool('select')} />}
      </div>
      <aside className="row-span-2 flex min-h-0 flex-col border-l border-ui-line bg-ui-panel">
        <div className="grid shrink-0 grid-cols-2 border-b border-ui-line">
          {(['props', 'layers'] as const).map((s) => (
            <button key={s} type="button" onClick={() => setSide(s)} className={`py-2 text-[11px] ${side === s ? 'text-ui-text shadow-[inset_0_-2px_0_var(--color-accent)]' : 'text-ui-muted hover:text-ui-text'}`}>
              {s === 'props' ? 'Propriétés' : 'Calques'}
            </button>
          ))}
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto">
          {side === 'props' ? (
            <DesignModeContext.Provider value={true}>
              <Inspector />
            </DesignModeContext.Provider>
          ) : (
            <LayersPanel />
          )}
        </div>
      </aside>
      {mode === 'layout' && <PagesStrip />}
    </div>
  )
}

function TopBar({ mode, style, setStyle, tool }: { mode: DesignMode; style: PenStyle; setStyle: (s: PenStyle) => void; tool: Tool }) {
  const doc = useDesign((s) => s.docs[mode])
  const page = useEditor((s) => s.project)
  const [busy, setBusy] = useState<string | null>(null)
  const format = FORMATS[mode].find((f) => f.width === page.width && f.height === page.height)
  const set = (patch: Partial<typeof doc>) => useDesign.getState().setDoc(mode, patch)

  const run = async (label: string, job: () => Promise<void>) => {
    setBusy(label)
    try {
      await job()
    } catch (e) {
      notify(`Export impossible : ${e instanceof Error ? e.message : String(e)}`, 'error')
    } finally {
      setBusy(null)
    }
  }
  const scale = doc.dpi / 96
  const name = doc.pages.length > 1 ? `${doc.name} - ${page.name}` : doc.name

  return (
    <div className="col-span-4 flex items-center gap-2 border-b border-ui-line bg-ui-panel px-3 text-[12px]">
      <input value={doc.name} onChange={(e) => set({ name: e.target.value })} className="h-7 w-40 rounded bg-ui-raised px-2 text-ui-text outline-none focus:ring-1 focus:ring-accent" title="Nom du document" />
      <select
        value={format?.id ?? 'custom'}
        onChange={(e) => {
          const f = FORMATS[mode].find((x) => x.id === e.target.value)
          if (f) setPageSize(f.width, f.height)
        }}
        className="h-7 rounded bg-ui-raised px-1.5 text-ui-text outline-none"
      >
        {!format && <option value="custom">Personnalisé</option>}
        {FORMATS[mode].map((f) => (
          <option key={f.id} value={f.id}>
            {f.label} {f.mm ? `· ${f.mm[0]} × ${f.mm[1]} mm` : `· ${f.width} × ${f.height}`}
          </option>
        ))}
      </select>
      <SizeInput value={page.width} onChange={(w) => setPageSize(w, page.height)} />×<SizeInput value={page.height} onChange={(h) => setPageSize(page.width, h)} />
      {tool !== 'select' && (
        <>
          <div className="mx-1 h-4 w-px bg-ui-line" />
          <span className="text-ui-muted">Tracé :</span>
          <ColorPick label="Remplissage" value={style.fill} onChange={(fill) => setStyle({ ...style, fill })} />
          <ColorPick label="Contour" value={style.stroke} onChange={(stroke) => setStyle({ ...style, stroke })} />
          <input type="range" min={1} max={60} value={style.strokeWidth} onChange={(e) => setStyle({ ...style, strokeWidth: Number(e.target.value) })} className="w-20 accent-[var(--color-accent)]" title="Épaisseur du trait" />
          <span className="w-8 tabular-nums text-ui-muted">{style.strokeWidth}px</span>
        </>
      )}
      <div className="flex-1" />
      <label className="flex items-center gap-1.5 text-ui-muted" title="Exporter sans fond (logos)">
        <input type="checkbox" checked={doc.transparent} onChange={(e) => set({ transparent: e.target.checked })} className="accent-[var(--color-accent)]" /> Fond transparent
      </label>
      <select value={doc.dpi} onChange={(e) => set({ dpi: Number(e.target.value) })} className="h-7 rounded bg-ui-raised px-1.5 text-ui-text outline-none" title="Résolution des exports PNG, JPEG et PDF">
        <option value={96}>×1 (écran)</option>
        <option value={192}>×2 (Retina)</option>
        <option value={150}>150 ppp</option>
        <option value={300}>300 ppp (impression)</option>
      </select>
      {busy ? (
        <span className="text-ui-muted">{busy}…</span>
      ) : (
        <>
          <ExportBtn onClick={() => run('PNG', async () => saveExport(name, 'png', await pagePng(page, scale, doc.transparent)))}>PNG</ExportBtn>
          <ExportBtn onClick={() => run('JPEG', async () => saveExport(name, 'jpg', await pageRaster(page, scale, 'jpg')))}>JPEG</ExportBtn>
          <ExportBtn onClick={() => run('SVG', async () => saveExport(name, 'svg', pageToSvg(page, doc.transparent)))}>SVG</ExportBtn>
          <ExportBtn primary onClick={() => run('PDF', async () => saveExport(doc.name, 'pdf', await pagesPdf(useDesign.getState().docs[mode].pages, Math.max(150, doc.dpi))))}>
            PDF{doc.pages.length > 1 ? ` (${doc.pages.length} p.)` : ''}
          </ExportBtn>
        </>
      )}
    </div>
  )
}

function SizeInput({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  const [draft, setDraft] = useState(String(value))
  useEffect(() => setDraft(String(value)), [value])
  const commit = () => {
    const v = Math.round(Number(draft))
    if (v >= 16 && v <= 10000 && v !== value) onChange(v)
    else setDraft(String(value))
  }
  return <input value={draft} onChange={(e) => setDraft(e.target.value)} onBlur={commit} onKeyDown={(e) => e.key === 'Enter' && commit()} className="h-7 w-14 rounded bg-ui-raised px-1.5 text-center text-ui-text tabular-nums outline-none" title="Taille en pixels" />
}

function ColorPick({ label, value, onChange }: { label: string; value: string | null; onChange: (v: string | null) => void }) {
  return (
    <span className="flex items-center gap-1" title={label}>
      <label className="relative h-6 w-6 cursor-pointer overflow-hidden rounded border border-ui-line" style={{ background: value ?? undefined }}>
        {!value && <span className="absolute inset-0 bg-[linear-gradient(135deg,transparent_45%,#ff4d6d_45%,#ff4d6d_55%,transparent_55%)]" />}
        <input type="color" value={value ?? '#000000'} onChange={(e) => onChange(e.target.value)} className="absolute inset-0 opacity-0" />
      </label>
      {value && (
        <button type="button" onClick={() => onChange(null)} className="text-[10px] text-ui-faint hover:text-ui-text" title={`Sans ${label.toLowerCase()}`}>
          ✕
        </button>
      )}
    </span>
  )
}

function ExportBtn({ onClick, primary, children }: { onClick: () => void; primary?: boolean; children: ReactNode }) {
  return (
    <button type="button" onClick={onClick} className={`flex h-7 items-center gap-1 rounded-md px-2.5 ${primary ? 'bg-accent font-medium text-white hover:brightness-110' : 'bg-ui-raised text-ui-text hover:bg-ui-hover'}`}>
      <Download size={12} />
      {children}
    </button>
  )
}

/** Calques de la page, du dessus vers le dessous. */
function LayersPanel() {
  const layers = useEditor((s) => s.project.layers)
  const selection = useEditor((s) => s.selection)
  const ed = useEditor.getState()
  if (!layers.length) return <p className="p-4 text-[11px] text-ui-faint">Page vide : ajoutez des formes, du texte ou une image.</p>
  return (
    <div className="flex flex-col gap-0.5 p-2">
      {[...layers].reverse().map((l) => {
        const index = layers.indexOf(l)
        return (
          <div
            key={l.id}
            onClick={(e) => ed.select(e.shiftKey ? [...new Set([...selection, l.id])] : [l.id])}
            className={`group flex h-8 cursor-pointer items-center gap-1.5 rounded px-2 text-[12px] ${selection.includes(l.id) ? 'bg-accent-soft text-ui-text' : 'text-ui-muted hover:bg-ui-hover'}`}
          >
            <button type="button" onClick={(e) => (e.stopPropagation(), ed.updateLayer(l.id, 'Afficher', (x) => void (x.visible = !x.visible)))} title={l.visible ? 'Masquer' : 'Afficher'}>
              {l.visible ? <Eye size={13} /> : <EyeOff size={13} />}
            </button>
            <span className="min-w-0 flex-1 truncate">{l.name}</span>
            <div className="hidden gap-0.5 group-hover:flex">
              <Mini title="Monter" onClick={() => ed.reorderLayer(l.id, index + 1)}>
                ▲
              </Mini>
              <Mini title="Descendre" onClick={() => ed.reorderLayer(l.id, index - 1)}>
                ▼
              </Mini>
            </div>
            <button type="button" onClick={(e) => (e.stopPropagation(), ed.updateLayer(l.id, 'Verrouiller', (x) => void (x.locked = !x.locked)))} title={l.locked ? 'Déverrouiller' : 'Verrouiller'} className={l.locked ? 'text-amber-300' : 'opacity-0 group-hover:opacity-100'}>
              {l.locked ? <Lock size={12} /> : <Unlock size={12} />}
            </button>
          </div>
        )
      })}
    </div>
  )
}

function Mini({ title, onClick, children }: { title: string; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" title={title} onClick={(e) => (e.stopPropagation(), onClick())} className="rounded px-1 text-[9px] text-ui-muted hover:bg-ui-hover hover:text-ui-text">
      {children}
    </button>
  )
}

/** Mise en page : les pages du document. */
function PagesStrip() {
  const doc = useDesign((s) => s.docs.layout)
  return (
    <div className="col-start-3 flex min-w-0 items-center gap-3 overflow-x-auto border-t border-ui-line bg-ui-panel px-3">
      {doc.pages.map((p, i) => (
        <div key={p.id + i} className="group relative flex shrink-0 flex-col items-center gap-1">
          <button type="button" onClick={() => selectPage(i)} className={`overflow-hidden rounded bg-white ring-2 ${i === doc.current ? 'ring-accent' : 'ring-transparent hover:ring-ui-faint'}`} style={{ height: 88, aspectRatio: `${p.width} / ${p.height}` }}>
            <Thumb natural project={p} time={0} />
          </button>
          <span className="text-[10px] text-ui-muted">Page {i + 1}</span>
          {doc.pages.length > 1 && (
            <button type="button" onClick={() => window.confirm(`Supprimer la page ${i + 1} ?`) && deletePage(i)} title="Supprimer la page" className="absolute right-1 top-1 hidden rounded bg-black/70 p-0.5 text-white group-hover:block">
              <Trash2 size={11} />
            </button>
          )}
        </div>
      ))}
      <div className="flex shrink-0 flex-col gap-1">
        <button type="button" onClick={() => addPage()} className="flex h-8 items-center gap-1.5 rounded-md bg-ui-raised px-2.5 text-[11px] text-ui-text hover:bg-ui-hover">
          <Plus size={12} /> Page
        </button>
        <button type="button" onClick={() => addPage(true)} className="flex h-8 items-center gap-1.5 rounded-md bg-ui-raised px-2.5 text-[11px] text-ui-text hover:bg-ui-hover">
          <Copy size={12} /> Dupliquer
        </button>
      </div>
    </div>
  )
}

/** Raccourcis des studios de design (le canevas de Motio s'occupe des glisser-déposer). */
function useDesignShortcuts(setTool: (t: Tool) => void): void {
  useEffect(() => {
    const editable = (t: EventTarget | null) => t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement || t instanceof HTMLSelectElement || (t instanceof HTMLElement && t.isContentEditable)
    const down = (e: KeyboardEvent) => {
      if (editable(e.target) || useVectorize.getState().request) return
      const s = useEditor.getState()
      const mod = e.metaKey || e.ctrlKey
      const k = e.key.toLowerCase()
      if (e.code === 'Space') {
        e.preventDefault()
        if (!e.repeat) useView.getState().setView({ spaceHeld: true, spacePanned: false })
        return
      }
      if (mod && k === 'z') return e.preventDefault(), e.shiftKey ? s.redo() : s.undo()
      if (mod && k === 'd') return e.preventDefault(), s.duplicateLayers(s.selection)
      if (mod && k === 'a') return e.preventDefault(), s.select(s.project.layers.filter((l) => !l.locked && l.type !== 'background').map((l) => l.id))
      if (mod) return
      if (e.key === 'Backspace' || e.key === 'Delete') return e.preventDefault(), s.removeLayers(s.selection)
      if (e.key === 'Escape') return s.select([])
      if (k === 'v') setTool('select')
      else if (k === 'p') setTool('pen')
      else if (k === 'n') setTool('pencil')
      else if (k === 't') s.addLayer(createText(s.project, 'title'))
      else if (k === 'r') s.addLayer(createShape(s.project, 'rect'))
      else if (k === 'e') s.addLayer(createShape(s.project, 'ellipse'))
      else if (e.shiftKey && e.code === 'Digit1') useView.getState().fitToScreen()
      else if (e.shiftKey && e.code === 'Digit0') useView.getState().zoomTo(1)
      const arrows: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }
      const dir = arrows[e.key]
      if (dir && s.selection.length) {
        e.preventDefault()
        const step = e.shiftKey ? 10 : 1
        s.updateLayers(s.selection, 'Déplacer', (l) => void ((l.transform.x += dir[0] * step), (l.transform.y += dir[1] * step)), { coalesce: 'nudge' })
      }
    }
    const up = (e: KeyboardEvent) => {
      if (e.code === 'Space') useView.getState().setView({ spaceHeld: false })
    }
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    return () => {
      window.removeEventListener('keydown', down)
      window.removeEventListener('keyup', up)
    }
  }, [setTool])
}

