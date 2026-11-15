import { AlertTriangle, ArrowRight, Clock, Copy, Film, FolderOpen, FolderSearch, MoreHorizontal, Plus, Search, Trash2, X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { FORMATS } from '@/model/formats'
import { useEditor, useIsDirty } from '@/store/editor'
import { useView } from '@/store/view'
import { THUMB_FRAMES, type LibraryEntry } from '../../../../shared/api'
import { newProject, openFromLibrary, openProject } from '../fileActions'
import { Logo } from '../Logo'
import { Thumb } from '../Thumb'
import { notify } from '../toast'
import { UpdatesFooter } from '../UpdateBanner'
import { aspectLabel, FormatIcon } from './FormatIcon'
import { useLibrary } from './library'

type Sort = 'recent' | 'name'

const relative = new Intl.RelativeTimeFormat('fr', { numeric: 'auto' })

/** « il y a 5 minutes », « hier », « le 3 mars »… */
function when(ms: number): string {
  const diff = (ms - Date.now()) / 1000
  const abs = Math.abs(diff)
  if (abs < 60) return 'à l’instant'
  if (abs < 3600) return relative.format(Math.round(diff / 60), 'minute')
  if (abs < 86400) return relative.format(Math.round(diff / 3600), 'hour')
  if (abs < 86400 * 7) return relative.format(Math.round(diff / 86400), 'day')
  return `le ${new Date(ms).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: abs > 86400 * 300 ? 'numeric' : undefined })}`
}

function seconds(d: number): string {
  const m = Math.floor(d / 60)
  const s = Math.round(d - m * 60)
  return `${m}:${String(s).padStart(2, '0')}`
}

const errorText = (e: unknown) => String(e instanceof Error ? e.message : e).replace(/^Error invoking remote method '[^']+': (Error: )?/, '')

/** Écran d'accueil : les projets, comme le gestionnaire de projets d'un logiciel de montage. */
export function ProjectsScreen() {
  const entries = useLibrary((s) => s.entries)
  const loaded = useLibrary((s) => s.loaded)
  const [query, setQuery] = useState('')
  const [sort, setSort] = useState<Sort>('recent')
  const desktop = !!window.motio
  const isMac = window.motio?.platform === 'darwin'

  useEffect(() => {
    useLibrary.getState().refresh()
    // Les projets peuvent avoir été déplacés ou supprimés pendant que Motio était en arrière-plan.
    const onFocus = () => useLibrary.getState().refresh()
    window.addEventListener('focus', onFocus)
    return () => window.removeEventListener('focus', onFocus)
  }, [])

  const shown = useMemo(() => {
    const q = query.trim().toLocaleLowerCase('fr')
    const list = q ? entries.filter((e) => e.name.toLocaleLowerCase('fr').includes(q) || e.path.toLocaleLowerCase('fr').includes(q)) : entries
    return sort === 'name' ? [...list].sort((a, b) => a.name.localeCompare(b.name, 'fr', { sensitivity: 'base' })) : list
  }, [entries, query, sort])

  return (
    <div className="flex h-full bg-ui-bg">
      <aside className="flex w-[244px] shrink-0 flex-col border-r border-ui-line bg-ui-panel">
        <div className={`flex h-[52px] shrink-0 items-center [-webkit-app-region:drag] ${isMac ? 'pl-[84px]' : 'pl-4'}`}>
          {!isMac && <Brand />}
        </div>
        <div className="flex flex-col gap-1.5 px-3 pb-4">
          {isMac && (
            <div className="mb-2 px-1">
              <Brand />
            </div>
          )}
          <button
            type="button"
            onClick={() => newProject()}
            className="flex h-9 items-center justify-center gap-2 rounded-lg bg-accent text-[13px] font-medium text-white hover:brightness-110"
          >
            <Plus size={16} /> Nouveau projet
          </button>
          <button
            type="button"
            onClick={() => openProject()}
            className="flex h-9 items-center justify-center gap-2 rounded-lg bg-ui-raised text-[13px] text-ui-text hover:bg-ui-hover"
          >
            <FolderOpen size={15} /> Ouvrir…
          </button>
        </div>
        <nav className="flex flex-col gap-0.5 px-3">
          <span className="px-2 pb-1 text-[10px] font-semibold uppercase tracking-wider text-ui-faint">Bibliothèque</span>
          <div className="flex h-8 items-center gap-2 rounded-md bg-ui-hover px-2 text-[12px] text-ui-text">
            <Clock size={14} className="text-ui-muted" /> Projets récents
            <span className="ml-auto text-[11px] text-ui-faint tabular-nums">{entries.length}</span>
          </div>
        </nav>
        <div className="flex-1" />
        <UpdatesFooter />
      </aside>

      <main className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-[52px] shrink-0 items-center gap-3 border-b border-ui-line px-6 [-webkit-app-region:drag]">
          <h1 className="text-[15px] font-semibold">Projets</h1>
          <div className="flex-1" />
          <label className="flex h-8 w-64 items-center gap-2 rounded-md bg-ui-raised px-2.5 text-ui-muted [-webkit-app-region:no-drag] focus-within:ring-1 focus-within:ring-accent">
            <Search size={14} />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Rechercher un projet"
              className="min-w-0 flex-1 bg-transparent text-[12px] text-ui-text outline-none placeholder:text-ui-faint"
            />
            {query && (
              <button type="button" onClick={() => setQuery('')} title="Effacer" className="text-ui-faint hover:text-ui-text">
                <X size={13} />
              </button>
            )}
          </label>
          <div className="flex h-8 rounded-md bg-ui-raised p-0.5 [-webkit-app-region:no-drag]">
            {(['recent', 'name'] as const).map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setSort(s)}
                className={`rounded px-2.5 text-[12px] ${sort === s ? 'bg-ui-hover text-ui-text' : 'text-ui-muted hover:text-ui-text'}`}
              >
                {s === 'recent' ? 'Récents' : 'Nom'}
              </button>
            ))}
          </div>
        </header>

        <div className="min-h-0 flex-1 overflow-y-auto px-6 pb-10 pt-5">
          <CurrentSession />

          <Section title="Commencer un projet">
            <div className="grid grid-cols-[repeat(auto-fill,minmax(150px,1fr))] gap-3">
              {FORMATS.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => newProject(f.id)}
                  className="group flex items-center gap-3 rounded-lg bg-ui-panel px-3 py-3 text-left ring-1 ring-ui-line hover:bg-ui-raised hover:ring-accent/60"
                >
                  <span className="text-ui-muted group-hover:text-accent">
                    <FormatIcon width={f.width} height={f.height} size={28} />
                  </span>
                  <span className="flex min-w-0 flex-col">
                    <span className="text-[12px] font-medium text-ui-text">{f.label.split(' · ')[0]}</span>
                    <span className="truncate text-[11px] text-ui-faint">{f.label.split(' · ')[1]}</span>
                  </span>
                </button>
              ))}
            </div>
          </Section>

          <Section title={query ? `Résultats pour « ${query} »` : 'Projets récents'}>
            {!desktop ? (
              <Empty icon={<Film size={22} />} title="Bibliothèque disponible dans l’application de bureau">
                Dans le navigateur, ouvrez un fichier .motio ou créez un nouveau projet.
              </Empty>
            ) : !loaded ? null : entries.length === 0 ? (
              <Empty icon={<Film size={22} />} title="Aucun projet pour l’instant">
                Créez votre premier projet : il apparaîtra ici, avec un aperçu animé.
              </Empty>
            ) : shown.length === 0 ? (
              <Empty icon={<Search size={22} />} title="Aucun projet ne correspond">
                Essayez un autre nom.
              </Empty>
            ) : (
              <div className="grid grid-cols-[repeat(auto-fill,minmax(220px,1fr))] gap-4">
                {shown.map((e) => (
                  <ProjectCard key={e.path} entry={e} />
                ))}
              </div>
            )}
          </Section>
        </div>
      </main>
    </div>
  )
}

function Brand() {
  return (
    <span className="flex items-center gap-2 text-[14px] font-bold tracking-tight">
      <Logo size={22} />
      Motio
    </span>
  )
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mb-8">
      <h2 className="mb-3 text-[11px] font-semibold uppercase tracking-wider text-ui-faint">{title}</h2>
      {children}
    </section>
  )
}

function Empty({ icon, title, children }: { icon: ReactNode; title: string; children: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-ui-line px-6 py-12 text-center">
      <span className="text-ui-faint">{icon}</span>
      <span className="text-[13px] font-medium text-ui-text">{title}</span>
      <span className="max-w-sm text-[12px] text-ui-muted">{children}</span>
    </div>
  )
}

/** Projet ouvert dans l'éditeur (ou restauré de la session précédente) : on le reprend tel quel. */
function CurrentSession() {
  const hasSession = useView((s) => s.hasSession)
  const project = useEditor((s) => s.project)
  const filePath = useEditor((s) => s.filePath)
  const dirty = useIsDirty()
  if (!hasSession) return null
  const resume = () => useView.getState().setScreen('editor')
  return (
    <section className="mb-8">
      <div
        role="button"
        tabIndex={0}
        onClick={resume}
        onKeyDown={(e) => e.key === 'Enter' && resume()}
        className="group flex cursor-pointer items-center gap-5 overflow-hidden rounded-xl bg-gradient-to-r from-accent/15 via-ui-panel to-ui-panel p-3 ring-1 ring-ui-line hover:ring-accent/60"
      >
        <div className="flex aspect-video w-[220px] shrink-0 items-center justify-center overflow-hidden rounded-lg bg-black ring-1 ring-black/40">
          <div
            style={{
              aspectRatio: `${project.width} / ${project.height}`,
              ...(project.width >= project.height * (16 / 9) ? { width: '100%' } : { height: '100%' }),
            }}
          >
            <Thumb natural project={project} time={Math.min(project.duration * 0.4, Math.max(0, project.duration - 1 / project.fps))} />
          </div>
        </div>
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-accent">Reprendre</span>
          <span className="truncate text-[17px] font-semibold">{project.name}</span>
          <span className="truncate text-[12px] text-ui-muted">
            {aspectLabel(project.width, project.height)} · {project.width} × {project.height} · {seconds(project.duration)} · {project.fps} i/s
          </span>
          <span className="truncate text-[11px] text-ui-faint">
            {dirty ? (filePath ? 'Modifications non enregistrées (sauvegarde automatique)' : 'Jamais enregistré (sauvegarde automatique)') : 'Enregistré'}
          </span>
        </div>
        <span className="mr-2 flex h-9 items-center gap-2 rounded-lg bg-accent px-4 text-[13px] font-medium text-white group-hover:brightness-110">
          Ouvrir l’éditeur <ArrowRight size={15} />
        </span>
      </div>
    </section>
  )
}

function ProjectCard({ entry }: { entry: LibraryEntry }) {
  const [frame, setFrame] = useState<number | null>(null)
  const [menu, setMenu] = useState(false)
  const current = useEditor((s) => s.filePath === entry.path)
  const open = () => {
    if (!entry.exists) {
      notify('Le fichier de ce projet est introuvable. A-t-il été déplacé ou supprimé ?', 'error')
      return
    }
    openFromLibrary(entry)
  }
  const shownFrame = frame ?? 2

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={open}
      onKeyDown={(e) => e.key === 'Enter' && e.target === e.currentTarget && open()}
      className={`group relative flex cursor-pointer flex-col rounded-xl bg-ui-panel ring-1 outline-none hover:bg-ui-raised focus-visible:ring-accent ${current ? 'ring-accent/70' : 'ring-ui-line hover:ring-ui-faint/60'}`}
    >
      <div
        className="relative aspect-video overflow-hidden rounded-t-xl bg-black"
        onMouseMove={(e) => {
          const r = e.currentTarget.getBoundingClientRect()
          setFrame(Math.min(THUMB_FRAMES - 1, Math.max(0, Math.floor(((e.clientX - r.left) / r.width) * THUMB_FRAMES))))
        }}
        onMouseLeave={() => setFrame(null)}
      >
        {entry.thumbnail ? (
          <div
            className={`absolute inset-0 bg-no-repeat ${entry.exists ? '' : 'opacity-40 grayscale'}`}
            style={{
              backgroundImage: `url(${entry.thumbnail})`,
              backgroundSize: `${THUMB_FRAMES * 100}% 100%`,
              backgroundPositionX: `${(shownFrame / (THUMB_FRAMES - 1)) * 100}%`,
            }}
          />
        ) : (
          <div className="absolute inset-0 flex items-center justify-center text-ui-faint">
            <FormatIcon width={entry.width || 16} height={entry.height || 9} size={36} />
          </div>
        )}
        {frame !== null && entry.thumbnail && (
          <div className="absolute inset-x-0 bottom-0 h-0.5 bg-white/10">
            <div className="h-full bg-accent" style={{ width: `${((frame + 1) / THUMB_FRAMES) * 100}%` }} />
          </div>
        )}
        {!entry.exists && (
          <span className="absolute left-2 top-2 flex items-center gap-1 rounded bg-red-500/90 px-1.5 py-0.5 text-[10px] font-medium text-white">
            <AlertTriangle size={11} /> Introuvable
          </span>
        )}
        {current && <span className="absolute left-2 top-2 rounded bg-accent px-1.5 py-0.5 text-[10px] font-medium text-white">Ouvert</span>}
        <span className="absolute bottom-1.5 right-1.5 rounded bg-black/70 px-1.5 py-0.5 text-[10px] text-white/90 tabular-nums">{seconds(entry.duration)}</span>
      </div>
      <div className="flex items-start gap-1 px-3 py-2.5">
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="truncate text-[13px] font-medium text-ui-text" title={entry.name}>
            {entry.name}
          </span>
          <span className="truncate text-[11px] text-ui-faint" title={entry.path}>
            {aspectLabel(entry.width, entry.height)} · {entry.width} × {entry.height} · {when(entry.usedAt)}
          </span>
        </div>
        <button
          type="button"
          title="Plus d’actions"
          onClick={(e) => {
            e.stopPropagation()
            setMenu((m) => !m)
          }}
          className={`-mr-1 flex h-7 w-7 shrink-0 items-center justify-center rounded text-ui-muted hover:bg-ui-hover hover:text-ui-text ${menu ? 'bg-ui-hover text-ui-text' : 'opacity-0 group-hover:opacity-100 focus:opacity-100'}`}
        >
          <MoreHorizontal size={16} />
        </button>
      </div>
      {menu && <CardMenu entry={entry} onClose={() => setMenu(false)} onOpen={open} />}
    </div>
  )
}

function CardMenu({ entry, onClose, onOpen }: { entry: LibraryEntry; onClose: () => void; onOpen: () => void }) {
  const ref = useRef<HTMLDivElement>(null)
  const motio = window.motio!
  const finder = motio.platform === 'darwin' ? 'Afficher dans le Finder' : 'Afficher dans le dossier'

  useEffect(() => {
    const close = (e: PointerEvent) => !ref.current?.contains(e.target as Node) && onClose()
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('pointerdown', close)
    window.addEventListener('keydown', esc)
    return () => {
      window.removeEventListener('pointerdown', close)
      window.removeEventListener('keydown', esc)
    }
  }, [onClose])

  const run = (action: () => Promise<unknown> | void) => async () => {
    onClose()
    try {
      await action()
    } catch (e) {
      notify(errorText(e), 'error')
    }
    useLibrary.getState().refresh()
  }

  const isCurrent = useEditor.getState().filePath === entry.path
  const items: (MenuItem | 'separator')[] = [
    { label: 'Ouvrir', icon: <ArrowRight size={14} />, onClick: () => onOpen(), disabled: !entry.exists },
    { label: finder, icon: <FolderSearch size={14} />, onClick: run(() => motio.revealInFinder(entry.path)), disabled: !entry.exists },
    {
      label: 'Dupliquer',
      icon: <Copy size={14} />,
      disabled: !entry.exists,
      onClick: run(async () => {
        await motio.duplicateProject(entry.path)
        notify(`Copie de « ${entry.name} » créée`)
      }),
    },
    'separator',
    { label: 'Retirer de la liste', icon: <X size={14} />, onClick: run(() => motio.removeFromLibrary(entry.path)) },
    {
      label: 'Mettre à la corbeille',
      icon: <Trash2 size={14} />,
      danger: true,
      disabled: !entry.exists || isCurrent,
      hint: isCurrent ? 'Projet ouvert dans l’éditeur' : undefined,
      onClick: run(async () => {
        if (!window.confirm(`Mettre « ${entry.name} » à la corbeille ?\n\nLe fichier pourra être récupéré depuis la corbeille.`)) return
        await motio.trashProject(entry.path)
        notify(`« ${entry.name} » a été mis à la corbeille`)
      }),
    },
  ]

  return (
    <div
      ref={ref}
      onClick={(e) => e.stopPropagation()}
      className="absolute right-2 top-[calc(100%-6px)] z-30 min-w-52 rounded-md border border-ui-line bg-ui-raised py-1 shadow-2xl"
    >
      {items.map((item, i) =>
        item === 'separator' ? (
          <div key={i} className="my-1 h-px bg-ui-line" />
        ) : (
          <button
            key={i}
            type="button"
            disabled={item.disabled}
            title={item.hint}
            onClick={item.onClick}
            className={`flex w-full items-center gap-2.5 px-3 py-1.5 text-left text-[12px] hover:bg-ui-hover disabled:pointer-events-none disabled:opacity-40 ${item.danger ? 'text-red-400' : 'text-ui-text'}`}
          >
            <span className={item.danger ? '' : 'text-ui-muted'}>{item.icon}</span>
            {item.label}
          </button>
        ),
      )}
    </div>
  )
}

interface MenuItem {
  label: string
  icon: ReactNode
  onClick: () => void
  disabled?: boolean
  danger?: boolean
  hint?: string
}
