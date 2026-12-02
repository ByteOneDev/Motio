import { Captions, Film, Shapes, Shuffle } from 'lucide-react'
import { useState, type CSSProperties } from 'react'
import { TEXT_STYLES } from '@/model/factories'
import { STICKER_CATEGORIES, STICKERS, stickerDataUrl } from '@/assets/stickers'
import { addSticker, addTitle } from '../actions'
import type { TitleClip } from '../model'
import { Bin } from '../ui/Bin'
import { Inspector } from '../ui/Inspector'
import { Timeline } from '../ui/Timeline'
import { TransitionsPanel } from '../ui/Transitions'
import { Viewer } from '../ui/Viewer'

type Tab = 'media' | 'titles' | 'elements' | 'transitions'

/** Page Montage : bibliothèque à gauche, moniteur au centre, réglages à droite, timeline en bas. */
export function EditPage() {
  const [tab, setTab] = useState<Tab>('media')
  const tabs: { id: Tab; label: string; icon: React.ReactNode }[] = [
    { id: 'media', label: 'Médias', icon: <Film size={14} /> },
    { id: 'titles', label: 'Titres', icon: <Captions size={14} /> },
    { id: 'elements', label: 'Éléments', icon: <Shapes size={14} /> },
    { id: 'transitions', label: 'Transitions', icon: <Shuffle size={14} /> },
  ]
  return (
    <div className="grid min-h-0 flex-1 grid-cols-[260px_1fr_280px] grid-rows-[1fr_minmax(250px,36%)]">
      <aside className="flex min-h-0 flex-col border-r border-ui-line bg-ui-panel">
        <nav className="grid shrink-0 grid-cols-4 border-b border-ui-line">
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`flex flex-col items-center gap-1 py-2 text-[10px] ${tab === t.id ? 'text-ui-text shadow-[inset_0_-2px_0_var(--color-accent)]' : 'text-ui-muted hover:text-ui-text'}`}
            >
              {t.icon}
              {t.label}
            </button>
          ))}
        </nav>
        <div className="min-h-0 flex-1 overflow-y-auto p-3">
          {tab === 'media' && <Bin />}
          {tab === 'titles' && <TitlesPanel />}
          {tab === 'elements' && <ElementsPanel />}
          {tab === 'transitions' && <TransitionsPanel />}
        </div>
      </aside>
      <Viewer />
      <Inspector />
      <div className="col-span-3 min-h-0">
        <Timeline />
      </div>
    </div>
  )
}

/** Modèles de titres prêts à l'emploi (texte, style et position), insérés à la tête de lecture. */
const TITLE_TEMPLATES: { label: string; style: string; text: string; position: TitleClip['position'] }[] = [
  { label: 'Titre d’ouverture', style: 'impact', text: 'MON TUTORIEL', position: 'center' },
  { label: 'Chapitre', style: 'title', text: 'Étape 1', position: 'center' },
  { label: 'Tiers inférieur', style: 'label', text: 'Votre nom · Votre rôle', position: 'lower-third' },
  { label: 'Sous-titre en bas', style: 'caption', text: 'Ce que je dis à l’écran', position: 'bottom' },
  { label: 'Astuce', style: 'key', text: '⌘ + S pour enregistrer', position: 'top' },
  { label: 'Citation', style: 'quote', text: '« Simple et efficace »', position: 'center' },
  { label: 'Générique de fin', style: 'subtitle', text: 'Merci d’avoir regardé !', position: 'center' },
  { label: 'Grand titre néon', style: 'neon', text: 'C’EST PARTI', position: 'center' },
  { label: 'Titre élégant', style: 'elegant', text: 'Un voyage en images', position: 'center' },
  { label: 'Rétro', style: 'retro', text: 'NIVEAU 1', position: 'center' },
  { label: 'Contour', style: 'outlined', text: 'AVANT / APRÈS', position: 'top' },
  { label: 'Note manuscrite', style: 'handwritten', text: 'Mon conseil !', position: 'bottom' },
  { label: 'Ligne de commande', style: 'code', text: 'npm install', position: 'bottom' },
  { label: 'Question', style: 'title', text: 'Pourquoi ça marche ?', position: 'center' },
  { label: 'Abonnez-vous', style: 'label', text: 'Abonnez-vous !', position: 'lower-third' },
  { label: 'Date et lieu', style: 'caption', text: 'Paris · 12 juin', position: 'lower-third' },
  { label: 'À suivre', style: 'impact', text: 'À SUIVRE…', position: 'bottom' },
]

function TitlesPanel() {
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-1.5">
        <h3 className="text-[11px] font-semibold uppercase tracking-wide text-ui-faint">Modèles</h3>
        {TITLE_TEMPLATES.map((t) => (
          <button key={t.label} type="button" onClick={() => addTitle(t.style, t.text, t.position)} className="rounded-md border border-ui-line bg-ui-raised px-2.5 py-2 text-left hover:border-accent/60 hover:bg-ui-hover">
            <span className="block text-[12px] text-ui-text">{t.label}</span>
            <span className="block truncate text-[10px] text-ui-faint">{t.text}</span>
          </button>
        ))}
      </div>
      <div className="flex flex-col gap-1.5">
        <h3 className="text-[11px] font-semibold uppercase tracking-wide text-ui-faint">Styles de texte</h3>
        <div className="grid grid-cols-2 gap-1.5">
          {TEXT_STYLES.map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => addTitle(s.id, s.text)}
              className="flex h-14 items-center justify-center overflow-hidden rounded-md border border-ui-line bg-ui-raised px-1 hover:border-accent/60 hover:bg-ui-hover"
              title={`Ajouter un titre « ${s.label} » à la tête de lecture`}
            >
              <span className="truncate" style={preview(s.props)}>
                {s.label}
              </span>
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}

/** Éléments graphiques (flèches, bulles, badges…) posés par-dessus la vidéo. */
function ElementsPanel() {
  const [category, setCategory] = useState('all')
  const shown = category === 'all' ? STICKERS : STICKERS.filter((s) => s.category === category)
  return (
    <div className="flex flex-col gap-2">
      <p className="text-[11px] leading-snug text-ui-faint">Cliquez pour poser l’élément en incrustation à la tête de lecture (3 s, avec fondus).</p>
      <div className="flex flex-wrap gap-1">
        {[{ id: 'all', label: 'Tout' }, ...STICKER_CATEGORIES].map((c) => (
          <button key={c.id} type="button" onClick={() => setCategory(c.id)} className={`rounded-full px-2 py-0.5 text-[10px] ${category === c.id ? 'bg-accent text-white' : 'bg-ui-raised text-ui-muted hover:text-ui-text'}`}>
            {c.label.split(' ')[0]}
          </button>
        ))}
      </div>
      <div className="grid grid-cols-3 gap-1.5">
        {shown.map((s) => (
          <button key={s.id} type="button" title={s.label} onClick={() => addSticker(s)} className="flex aspect-square items-center justify-center rounded-md border border-ui-line bg-[repeating-conic-gradient(#4a505c_0_25%,#3d424d_0_50%)] bg-[length:10px_10px] p-1.5 hover:border-accent/60">
            <img src={stickerDataUrl(s)} alt={s.label} className="max-h-full max-w-full" />
          </button>
        ))}
      </div>
    </div>
  )
}

function preview(p: (typeof TEXT_STYLES)[number]['props']): CSSProperties {
  return {
    fontFamily: p.fontFamily ?? '"Inter Variable", system-ui',
    fontWeight: p.fontWeight ?? 600,
    fontStyle: p.italic ? 'italic' : undefined,
    fontSize: 15,
    color: p.color ?? '#fff',
    textTransform: p.uppercase ? 'uppercase' : undefined,
    background: p.highlight?.color,
    padding: p.highlight ? '1px 6px' : undefined,
    borderRadius: p.highlight ? 6 : undefined,
  }
}
