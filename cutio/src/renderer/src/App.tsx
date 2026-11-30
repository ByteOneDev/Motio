import { Film, FilePlus2, FolderOpen, Music2, Save, Scissors, Upload } from 'lucide-react'
import { useEffect, useId, type ReactNode } from 'react'
import { useAudioPlayback } from '@/ui/audio'
import { useProjectFonts } from '@/ui/fonts'
import { Toasts } from '@/ui/toast'
import { usePlayback } from '@/ui/usePlayback'
import { newEdit, openEdit, saveEdit, useAutosave, useShortcuts } from './actions'
import { EditPage } from './pages/EditPage'
import { ExportPage } from './pages/ExportPage'
import { MediaPage } from './pages/MediaPage'
import { SoundPage } from './pages/SoundPage'
import { useCutio, useIsDirty, type Page } from './store'
import { useZoomPick } from './ui/Viewer'

const PAGES: { id: Page; label: string; icon: ReactNode }[] = [
  { id: 'media', label: 'Médias', icon: <Film size={16} /> },
  { id: 'edit', label: 'Montage', icon: <Scissors size={16} /> },
  { id: 'sound', label: 'Son', icon: <Music2 size={16} /> },
  { id: 'export', label: 'Export', icon: <Upload size={16} /> },
]

export function App() {
  usePlayback()
  useAudioPlayback()
  useProjectFonts()
  useAutosave()
  useShortcuts()
  const page = useCutio((s) => s.page)
  const name = useCutio((s) => s.edit.name)
  const dirty = useIsDirty()
  const isMac = window.cutio?.platform === 'darwin'

  useEffect(() => {
    document.title = `${name}${dirty ? ' — modifié' : ''} · Cutio`
    window.cutio?.setTitle(`${name}${dirty ? ' — modifié' : ''}`, dirty)
  }, [name, dirty])

  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && useZoomPick.getState().set(null)
    window.addEventListener('keydown', esc)
    return () => window.removeEventListener('keydown', esc)
  }, [])

  return (
    <div className="flex h-full flex-col">
      <header className={`flex h-11 shrink-0 items-center gap-3 border-b border-ui-line bg-ui-panel pr-3 [-webkit-app-region:drag] ${isMac ? 'pl-[84px]' : 'pl-3'}`}>
        <span className="flex items-center gap-1.5 text-[13px] font-bold tracking-tight">
          <CutioLogo /> Cutio
        </span>
        <div className="flex items-center gap-0.5 [-webkit-app-region:no-drag]">
          <BarButton title="Nouveau montage (⌘N)" onClick={() => newEdit()}>
            <FilePlus2 size={15} />
          </BarButton>
          <BarButton title="Ouvrir… (⌘O)" onClick={openEdit}>
            <FolderOpen size={15} />
          </BarButton>
          <BarButton title="Enregistrer (⌘S)" onClick={() => saveEdit()}>
            <Save size={15} />
          </BarButton>
        </div>
        <div className="min-w-0 flex-1 truncate text-center text-[12px] text-ui-muted">
          {name}
          {dirty && <span className="ml-1.5 text-ui-faint">— modifié</span>}
        </div>
        <button type="button" onClick={() => useCutio.getState().setPage('export')} className="flex h-7 items-center gap-1.5 rounded-md bg-accent px-3 text-[12px] font-medium text-white [-webkit-app-region:no-drag] hover:brightness-110">
          <Upload size={14} /> Exporter
        </button>
      </header>

      <main className="flex min-h-0 flex-1">
        {page === 'media' && <MediaPage />}
        {page === 'edit' && <EditPage />}
        {page === 'sound' && <SoundPage />}
        {page === 'export' && <ExportPage />}
      </main>

      {/* Les pages, comme dans DaVinci Resolve : une étape du travail par onglet. */}
      <nav className="flex h-11 shrink-0 items-center justify-center gap-1 border-t border-ui-line bg-ui-panel">
        {PAGES.map((p) => (
          <button
            key={p.id}
            type="button"
            onClick={() => useCutio.getState().setPage(p.id)}
            className={`flex h-8 items-center gap-2 rounded-md px-4 text-[12px] ${page === p.id ? 'bg-accent-soft text-ui-text ring-1 ring-accent/60' : 'text-ui-muted hover:bg-ui-hover hover:text-ui-text'}`}
          >
            {p.icon}
            {p.label}
          </button>
        ))}
      </nav>
      <Toasts />
    </div>
  )
}

function BarButton({ title, onClick, children }: { title: string; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" title={title} onClick={onClick} className="flex h-7 w-7 items-center justify-center rounded text-ui-muted hover:bg-ui-hover hover:text-ui-text">
      {children}
    </button>
  )
}

/** Logo : la courbe de Motio, tranchée par une coupe. */
export function CutioLogo({ size = 18 }: { size?: number }) {
  const id = useId()
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden>
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#38bdf8" />
          <stop offset="1" stopColor="#7c5cff" />
        </linearGradient>
      </defs>
      <rect width="64" height="64" rx="15" fill={`url(#${id})`} />
      <rect x="12" y="20" width="17" height="24" rx="3" fill="#fff" />
      <rect x="35" y="20" width="17" height="24" rx="3" fill="#fff" opacity="0.75" />
      <path d="M32 12 V52" stroke="#ffd60a" strokeWidth="4" strokeLinecap="round" />
    </svg>
  )
}
