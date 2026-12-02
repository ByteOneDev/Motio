import { Crosshair, Plus, Trash2, ZoomIn } from 'lucide-react'
import type { ReactNode } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { TEXT_STYLES } from '@/model/factories'
import { useEditor } from '@/store/editor'
import { addZoom, setTransition } from '../actions'
import { formatTimecode } from '../media'
import { clipLength, FORMATS, layoutMain, TITLE_POSITIONS, TRANSITIONS, type Edit, type FormatId, type FreeClip, type FreeTrack, type MainClip, type TitleClip } from '../model'
import { selectedClip, useCutio } from '../store'
import { TRANSITION_LABELS } from './Transitions'
import { useZoomPick } from './Viewer'

export function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-2.5 border-b border-ui-line px-3 py-3">
      <h3 className="text-[11px] font-semibold uppercase tracking-wide text-ui-faint">{title}</h3>
      {children}
    </section>
  )
}

export function Slider({ label, value, min, max, step = 0.01, format, onChange }: { label: string; value: number; min: number; max: number; step?: number; format: (v: number) => string; onChange: (v: number) => void }) {
  return (
    <label className="flex items-center gap-2 text-[11px] text-ui-muted">
      <span className="w-20 shrink-0">{label}</span>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} className="min-w-0 flex-1 accent-[var(--color-accent)]" />
      <span className="w-12 shrink-0 text-right tabular-nums text-ui-text">{format(value)}</span>
    </label>
  )
}

export function Select<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: { value: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <label className="flex items-center gap-2 text-[11px] text-ui-muted">
      <span className="w-20 shrink-0">{label}</span>
      <select value={value} onChange={(e) => onChange(e.target.value as T)} className="h-7 min-w-0 flex-1 rounded bg-ui-raised px-1.5 text-[12px] text-ui-text outline-none">
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  )
}

const pct = (v: number) => `${Math.round(v * 100)} %`
const sec = (v: number) => `${v.toFixed(1)} s`

/** Modification groupée pendant un glisser de curseur : une seule étape d'annulation par réglage. */
let pending: { key: string; timer: ReturnType<typeof setTimeout> } | null = null
function live(key: string, label: string, fn: (e: Edit) => Edit): void {
  const s = useCutio.getState()
  if (pending?.key !== key) {
    if (pending) {
      clearTimeout(pending.timer)
      s.endGesture(label)
    }
    s.beginGesture()
  } else clearTimeout(pending.timer)
  s.preview(fn(s.edit))
  pending = { key, timer: setTimeout(() => (useCutio.getState().endGesture(label), (pending = null)), 500) }
}

export function Inspector() {
  const sel = useCutio(useShallow((s) => selectedClip(s) ?? { track: null, clip: null }))
  const count = useCutio((s) => s.selection?.ids.length ?? 0)
  return (
    <aside className="flex min-h-0 flex-col overflow-y-auto border-l border-ui-line bg-ui-panel">
      {count > 1 ? (
        <Section title={`${count} clips sélectionnés`}>
          <p className="text-[11px] text-ui-faint">Supprimer (⌫), copier (⌘C) ou dupliquer (⌘D) agit sur toute la sélection.</p>
        </Section>
      ) : !sel.track || !sel.clip ? (
        <ProjectSettings />
      ) : sel.track === 'main' ? (
        <MainInspector clip={sel.clip as MainClip} />
      ) : sel.track === 'titles' ? (
        <TitleInspector title={sel.clip as TitleClip} />
      ) : (
        <FreeInspector track={sel.track} clip={sel.clip as FreeClip} />
      )}
    </aside>
  )
}

function ProjectSettings() {
  const edit = useCutio((s) => s.edit)
  const set = (label: string, fn: (e: Edit) => Edit) => useCutio.getState().apply(label, fn)
  return (
    <Section title="Montage">
      <input value={edit.name} onChange={(e) => live('name', 'Renommer', (ed) => ({ ...ed, name: e.target.value }))} className="h-8 rounded bg-ui-raised px-2 text-[13px] text-ui-text outline-none focus:ring-1 focus:ring-accent" />
      <Select label="Format" value={edit.aspect} options={(Object.keys(FORMATS) as FormatId[]).map((k) => ({ value: k, label: FORMATS[k].label }))} onChange={(v) => set('Format', (e) => ({ ...e, aspect: v }))} />
      <Select label="Images/s" value={String(edit.fps)} options={['24', '25', '30', '50', '60'].map((v) => ({ value: v, label: `${v} i/s` }))} onChange={(v) => set('Cadence', (e) => ({ ...e, fps: Number(v) }))} />
      <p className="text-[11px] leading-snug text-ui-faint">
        Sélectionnez un clip pour régler son volume, ses zooms ou sa transition. Raccourcis : Espace lecture, S couper, ⌫ supprimer, ⌘C/⌘X/⌘V, ⌘D dupliquer, I/O extrait.
      </p>
    </Section>
  )
}

function MainInspector({ clip }: { clip: MainClip }) {
  const media = useCutio((s) => s.edit.media.find((m) => m.id === clip.mediaId))
  const index = useCutio((s) => s.edit.main.findIndex((c) => c.id === clip.id))
  const start = useCutio((s) => layoutMain(s.edit.main).find((p) => p.clip.id === clip.id)?.start ?? 0)
  const pick = useZoomPick((s) => s.target)
  const update = (key: string, label: string, fn: (c: MainClip) => MainClip) => live(`${key}:${clip.id}`, label, (e) => ({ ...e, main: e.main.map((c) => (c.id === clip.id ? fn(c) : c)) }))
  const t = clip.transition
  return (
    <>
      <Section title={media?.kind === 'image' ? 'Image' : 'Clip vidéo'}>
        <div className="truncate text-[12px] text-ui-text" title={media?.path ?? media?.name}>
          {media?.name ?? 'Média manquant'}
        </div>
        <div className="text-[11px] text-ui-faint">
          {formatTimecode(start)} · durée {clipLength(clip).toFixed(2)} s{media?.kind === 'video' && ` · source ${clip.in.toFixed(1)}–${clip.out.toFixed(1)} s`}
        </div>
        {media?.kind === 'image' && (
          <Slider label="Durée" value={clipLength(clip)} min={0.5} max={20} step={0.1} format={sec} onChange={(v) => update('dur', 'Durée', (c) => ({ ...c, in: 0, out: v }))} />
        )}
        {media?.kind === 'video' && <Slider label="Volume" value={clip.volume} min={0} max={2} format={pct} onChange={(v) => update('vol', 'Volume', (c) => ({ ...c, volume: v }))} />}
      </Section>

      <Section title="Transition d’entrée">
        {index === 0 ? (
          <p className="text-[11px] text-ui-faint">Premier clip : pas de transition avant lui.</p>
        ) : (
          <>
            <Select label="Effet" value={t?.kind ?? 'none'} options={TRANSITIONS.map((k) => ({ value: k, label: TRANSITION_LABELS[k] }))} onChange={(k) => setTransition(k, clip.id, t?.duration)} />
            {t && <Slider label="Durée" value={t.duration} min={0.2} max={2} step={0.1} format={sec} onChange={(v) => update('tr', 'Durée de transition', (c) => ({ ...c, transition: c.transition && { ...c.transition, duration: v } }))} />}
          </>
        )}
      </Section>

      {media?.kind !== 'audio' && (
        <Section title="Zooms">
          <p className="text-[11px] leading-snug text-ui-faint">Rapprochez la caméra d’une zone de l’image (un bouton, une ligne de code…).</p>
          {clip.zooms.map((z, i) => (
            <div key={z.id} className="flex flex-col gap-2 rounded-md bg-ui-raised p-2">
              <div className="flex items-center gap-1 text-[11px] text-ui-text">
                <ZoomIn size={13} className="text-accent" /> Zoom {i + 1}
                <span className="text-ui-faint">· à {(start + z.at).toFixed(1)} s</span>
                <div className="flex-1" />
                <button type="button" title="Voir ce zoom" onClick={() => useEditor.getState().setTime(start + z.at + z.ramp + 0.05)} className="rounded px-1 text-ui-muted hover:bg-ui-hover">
                  ▶
                </button>
                <button type="button" title="Supprimer ce zoom" onClick={() => useCutio.getState().apply('Supprimer le zoom', (e) => ({ ...e, main: e.main.map((c) => (c.id === clip.id ? { ...c, zooms: c.zooms.filter((x) => x.id !== z.id) } : c)) }))} className="rounded p-0.5 text-ui-muted hover:bg-ui-hover hover:text-red-400">
                  <Trash2 size={12} />
                </button>
              </div>
              <Slider label="Grossir" value={z.scale} min={1.1} max={4} step={0.05} format={(v) => `×${v.toFixed(2)}`} onChange={(v) => update(`zs${z.id}`, 'Zoom', (c) => ({ ...c, zooms: c.zooms.map((x) => (x.id === z.id ? { ...x, scale: v } : x)) }))} />
              <Slider label="Durée" value={z.duration} min={0.5} max={Math.max(0.6, clipLength(clip) - z.at)} step={0.1} format={sec} onChange={(v) => update(`zd${z.id}`, 'Zoom', (c) => ({ ...c, zooms: c.zooms.map((x) => (x.id === z.id ? { ...x, duration: v, ramp: Math.min(x.ramp, v / 2) } : x)) }))} />
              <Slider label="Transition" value={z.ramp} min={0} max={Math.min(1.5, z.duration / 2)} step={0.05} format={sec} onChange={(v) => update(`zr${z.id}`, 'Zoom', (c) => ({ ...c, zooms: c.zooms.map((x) => (x.id === z.id ? { ...x, ramp: v } : x)) }))} />
              <button
                type="button"
                onClick={() => {
                  useEditor.getState().setTime(start + z.at + z.duration / 2)
                  useZoomPick.getState().set(pick?.zoomId === z.id ? null : { clipId: clip.id, zoomId: z.id })
                }}
                className={`flex h-7 items-center justify-center gap-1.5 rounded text-[11px] ${pick?.zoomId === z.id ? 'bg-accent text-white' : 'bg-ui-panel text-ui-text hover:bg-ui-hover'}`}
              >
                <Crosshair size={13} /> {pick?.zoomId === z.id ? 'Cliquez sur l’image…' : 'Choisir le centre sur l’image'}
              </button>
            </div>
          ))}
          <button type="button" onClick={() => addZoom()} className="flex h-8 items-center justify-center gap-1.5 rounded-md bg-accent-soft text-[12px] text-ui-text ring-1 ring-accent/40 hover:bg-accent/30">
            <Plus size={13} /> Zoom à la tête de lecture
          </button>
        </Section>
      )}
    </>
  )
}

function FreeInspector({ track, clip }: { track: FreeTrack; clip: FreeClip }) {
  const media = useCutio((s) => s.edit.media.find((m) => m.id === clip.mediaId))
  const update = (key: string, label: string, fn: (c: FreeClip) => FreeClip) => live(`${key}:${clip.id}`, label, (e) => ({ ...e, [track]: e[track].map((c) => (c.id === clip.id ? fn(c) : c)) }))
  const spots: [string, number, number][] = [
    ['↖', 0.2, 0.22],
    ['↑', 0.5, 0.22],
    ['↗', 0.8, 0.22],
    ['←', 0.2, 0.5],
    ['•', 0.5, 0.5],
    ['→', 0.8, 0.5],
    ['↙', 0.2, 0.78],
    ['↓', 0.5, 0.78],
    ['↘', 0.8, 0.78],
  ]
  return (
    <>
      <Section title={track === 'overlays' ? 'Incrustation' : track === 'music' ? 'Musique' : 'Voix ou effet'}>
        <div className="truncate text-[12px] text-ui-text">{media?.name ?? 'Média manquant'}</div>
        <div className="text-[11px] text-ui-faint">
          {formatTimecode(clip.start)} · durée {clipLength(clip).toFixed(2)} s
        </div>
        {media?.kind === 'image' && <Slider label="Durée" value={clipLength(clip)} min={0.5} max={30} step={0.1} format={sec} onChange={(v) => update('dur', 'Durée', (c) => ({ ...c, in: 0, out: v }))} />}
        {media?.kind !== 'image' && <Slider label="Volume" value={clip.volume} min={0} max={2} format={pct} onChange={(v) => update('vol', 'Volume', (c) => ({ ...c, volume: v }))} />}
        <Slider label="Fondu entrée" value={clip.fadeIn} min={0} max={Math.min(5, clipLength(clip) / 2)} step={0.1} format={sec} onChange={(v) => update('fi', 'Fondu', (c) => ({ ...c, fadeIn: v }))} />
        <Slider label="Fondu sortie" value={clip.fadeOut} min={0} max={Math.min(5, clipLength(clip) / 2)} step={0.1} format={sec} onChange={(v) => update('fo', 'Fondu', (c) => ({ ...c, fadeOut: v }))} />
      </Section>
      {track === 'overlays' && (
        <Section title="Position">
          <div className="grid w-28 grid-cols-3 gap-1 self-center">
            {spots.map(([icon, x, y]) => (
              <button
                key={icon}
                type="button"
                onClick={() => useCutio.getState().apply('Position', (e) => ({ ...e, overlays: e.overlays.map((c) => (c.id === clip.id ? { ...c, x, y } : c)) }))}
                className={`h-8 rounded text-[13px] ${Math.abs(clip.x - x) < 0.01 && Math.abs(clip.y - y) < 0.01 ? 'bg-accent text-white' : 'bg-ui-raised text-ui-muted hover:bg-ui-hover'}`}
              >
                {icon}
              </button>
            ))}
          </div>
          <Slider label="Taille" value={clip.size} min={0.05} max={1} format={pct} onChange={(v) => update('size', 'Taille', (c) => ({ ...c, size: v }))} />
          <Slider label="Horizontal" value={clip.x} min={0} max={1} format={pct} onChange={(v) => update('x', 'Position', (c) => ({ ...c, x: v }))} />
          <Slider label="Vertical" value={clip.y} min={0} max={1} format={pct} onChange={(v) => update('y', 'Position', (c) => ({ ...c, y: v }))} />
        </Section>
      )}
    </>
  )
}

function TitleInspector({ title }: { title: TitleClip }) {
  const update = (key: string, label: string, fn: (t: TitleClip) => TitleClip) => live(`${key}:${title.id}`, label, (e) => ({ ...e, titles: e.titles.map((t) => (t.id === title.id ? fn(t) : t)) }))
  const posLabels: Record<TitleClip['position'], string> = { top: 'En haut', center: 'Au centre', bottom: 'En bas', 'lower-third': 'Tiers inférieur' }
  return (
    <Section title="Titre">
      <textarea value={title.text} rows={3} onChange={(e) => update('text', 'Texte', (t) => ({ ...t, text: e.target.value }))} className="resize-none rounded bg-ui-raised p-2 text-[13px] text-ui-text outline-none focus:ring-1 focus:ring-accent" />
      <Select label="Style" value={title.style} options={TEXT_STYLES.map((s) => ({ value: s.id, label: s.label }))} onChange={(v) => useCutio.getState().apply('Style', (e) => ({ ...e, titles: e.titles.map((t) => (t.id === title.id ? { ...t, style: v } : t)) }))} />
      <Select label="Position" value={title.position} options={TITLE_POSITIONS.map((p) => ({ value: p, label: posLabels[p] }))} onChange={(v) => useCutio.getState().apply('Position', (e) => ({ ...e, titles: e.titles.map((t) => (t.id === title.id ? { ...t, position: v } : t)) }))} />
      <Select
        label="Apparition"
        value={title.animation}
        options={[
          { value: 'none', label: 'Aucune' },
          { value: 'fade', label: 'Fondu' },
          { value: 'pop', label: 'Pop' },
          { value: 'slide', label: 'Glissement' },
          { value: 'typewriter', label: 'Machine à écrire' },
        ]}
        onChange={(v) => useCutio.getState().apply('Apparition', (e) => ({ ...e, titles: e.titles.map((t) => (t.id === title.id ? { ...t, animation: v } : t)) }))}
      />
      <Slider label="Durée" value={title.duration} min={0.5} max={20} step={0.1} format={sec} onChange={(v) => update('dur', 'Durée', (t) => ({ ...t, duration: v }))} />
    </Section>
  )
}
