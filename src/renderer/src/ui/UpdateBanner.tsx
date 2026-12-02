import { ArrowDownCircle, CheckCircle2, ExternalLink, Loader2, RefreshCw, RotateCw, X } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useView } from '@/store/view'
import { checkForUpdates, downloadUpdate, installUpdate, setAutoUpdate, updateLabel, useUpdates } from './updates'

/**
 * Bandeau discret en haut à droite : une nouvelle version est prête (ou disponible).
 * En mode automatique, le téléchargement se fait en silence ; on ne parle qu'une fois prêt.
 */
export function UpdateBanner() {
  const state = useUpdates((s) => s.state)
  const dismissed = useUpdates((s) => s.dismissed)
  const screen = useView((s) => s.screen)
  const [notesOpen, setNotesOpen] = useState(false)
  if (!state) return null
  const s = state.status

  let content: ReactNode = null
  if (s.state === 'ready' && dismissed !== s.version) {
    content = (
      <>
        <Title icon={<CheckCircle2 size={16} className="text-emerald-400" />}>Motio {s.version} est prêt</Title>
        <p className="text-[12px] leading-snug text-ui-muted">Redémarrez pour l’installer. Sinon, il s’installera quand vous quitterez Motio.</p>
        <Notes notes={s.notes} open={notesOpen} onToggle={() => setNotesOpen((o) => !o)} />
        <Actions
          primary={{ label: 'Redémarrer', icon: <RotateCw size={13} />, onClick: () => installUpdate() }}
          onLater={() => useUpdates.getState().dismiss(s.version)}
        />
      </>
    )
  } else if (s.state === 'available' && (s.manual || !state.auto) && dismissed !== s.version) {
    content = (
      <>
        <Title icon={<ArrowDownCircle size={16} className="text-accent" />}>Motio {s.version} est disponible</Title>
        <p className="text-[12px] leading-snug text-ui-muted">
          {s.manual ? 'Téléchargez-la depuis sa page, puis remplacez l’application.' : `Vous utilisez la version ${state.current}.`}
        </p>
        <Notes notes={s.notes} open={notesOpen} onToggle={() => setNotesOpen((o) => !o)} />
        <Actions
          primary={
            s.manual
              ? { label: 'Ouvrir la page', icon: <ExternalLink size={13} />, onClick: () => downloadUpdate() }
              : { label: 'Télécharger', icon: <ArrowDownCircle size={13} />, onClick: () => downloadUpdate() }
          }
          onLater={() => useUpdates.getState().dismiss(s.version)}
        />
      </>
    )
  } else if (s.state === 'downloading' && (state.manual || !state.auto) && dismissed !== s.version) {
    content = (
      <>
        <Title icon={<Loader2 size={16} className="animate-spin text-accent" />}>Téléchargement de Motio {s.version}</Title>
        <Progress value={s.progress} />
      </>
    )
  }
  if (!content) return null

  return (
    // Éditeur : en haut du canevas, sans masquer l'inspecteur. Écran Projets : en bas à droite.
    <div className={`fixed z-40 flex w-[320px] flex-col gap-2 rounded-xl border border-ui-line bg-ui-raised/95 p-3.5 shadow-2xl backdrop-blur ${screen === 'editor' ? 'right-[300px] top-[52px]' : 'bottom-4 right-4'}`}>
      {content}
    </div>
  )
}

function Title({ icon, children }: { icon: ReactNode; children: ReactNode }) {
  return (
    <div className="flex items-center gap-2 text-[13px] font-semibold text-ui-text">
      {icon}
      {children}
    </div>
  )
}

function Notes({ notes, open, onToggle }: { notes: string; open: boolean; onToggle: () => void }) {
  if (!notes) return null
  return (
    <div className="flex flex-col gap-1">
      <button type="button" onClick={onToggle} className="self-start text-[11px] text-accent hover:underline">
        {open ? 'Masquer les nouveautés' : 'Voir les nouveautés'}
      </button>
      {open && <p className="max-h-40 overflow-y-auto whitespace-pre-line rounded-md bg-ui-panel p-2 text-[11px] leading-relaxed text-ui-muted select-text">{notes}</p>}
    </div>
  )
}

function Actions({ primary, onLater }: { primary: { label: string; icon: ReactNode; onClick: () => void }; onLater: () => void }) {
  return (
    <div className="mt-1 flex justify-end gap-2">
      <button type="button" onClick={onLater} className="h-7 rounded-md px-2.5 text-[12px] text-ui-muted hover:bg-ui-hover hover:text-ui-text">
        Plus tard
      </button>
      <button type="button" onClick={primary.onClick} className="flex h-7 items-center gap-1.5 rounded-md bg-accent px-3 text-[12px] font-medium text-white hover:brightness-110">
        {primary.icon}
        {primary.label}
      </button>
    </div>
  )
}

function Progress({ value }: { value: number }) {
  return (
    <div className="flex items-center gap-2">
      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-ui-panel">
        <div className="h-full rounded-full bg-accent transition-[width]" style={{ width: `${Math.round(value * 100)}%` }} />
      </div>
      <span className="w-9 text-right text-[11px] text-ui-muted tabular-nums">{Math.round(value * 100)} %</span>
    </div>
  )
}

/** Pied de l'écran Projets : version installée, état des mises à jour et réglages. */
export function UpdatesFooter() {
  const state = useUpdates((s) => s.state)
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const close = (e: PointerEvent) => !root.current?.contains(e.target as Node) && setOpen(false)
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    window.addEventListener('pointerdown', close)
    window.addEventListener('keydown', esc)
    return () => {
      window.removeEventListener('pointerdown', close)
      window.removeEventListener('keydown', esc)
    }
  }, [open])

  if (!state) {
    return <div className="border-t border-ui-line px-4 py-3 text-[11px] text-ui-faint">Motio · version web</div>
  }
  const s = state.status
  const highlight = s.state === 'ready' || s.state === 'available'

  return (
    <div ref={root} className="relative border-t border-ui-line p-2">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className={`flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left hover:bg-ui-hover ${open ? 'bg-ui-hover' : ''}`}
      >
        <span className="relative flex h-2 w-2">
          <span className={`h-2 w-2 rounded-full ${highlight ? 'bg-accent' : s.state === 'error' ? 'bg-red-500' : s.state === 'up-to-date' ? 'bg-emerald-500' : 'bg-ui-faint'}`} />
          {highlight && <span className="absolute inset-0 animate-ping rounded-full bg-accent/60" />}
        </span>
        <span className="flex min-w-0 flex-col">
          <span className="text-[12px] text-ui-text">Motio {state.current}</span>
          <span className="truncate text-[11px] text-ui-faint">{updateLabel(state)}</span>
        </span>
      </button>

      {open && (
        <div className="absolute bottom-[calc(100%+4px)] left-2 right-2 z-30 flex flex-col gap-3 rounded-lg border border-ui-line bg-ui-raised p-3 shadow-2xl">
          <div className="flex items-center justify-between">
            <span className="text-[13px] font-semibold">Mises à jour</span>
            <button type="button" onClick={() => setOpen(false)} className="rounded p-0.5 text-ui-muted hover:bg-ui-hover hover:text-ui-text" title="Fermer">
              <X size={14} />
            </button>
          </div>

          <div className="text-[12px] text-ui-muted">
            {s.state === 'unsupported' ? s.reason : s.state === 'error' ? s.message : updateLabel(state)}
            {s.state === 'up-to-date' && <span className="text-ui-faint"> · vérifié {new Date(s.checkedAt).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}</span>}
          </div>
          {s.state === 'downloading' && <Progress value={s.progress} />}

          {s.state === 'ready' ? (
            <button type="button" onClick={() => installUpdate()} className="flex h-8 items-center justify-center gap-1.5 rounded-md bg-accent text-[12px] font-medium text-white hover:brightness-110">
              <RotateCw size={13} /> Redémarrer et installer
            </button>
          ) : s.state === 'available' ? (
            <button type="button" onClick={() => downloadUpdate()} className="flex h-8 items-center justify-center gap-1.5 rounded-md bg-accent text-[12px] font-medium text-white hover:brightness-110">
              {s.manual ? <ExternalLink size={13} /> : <ArrowDownCircle size={13} />}
              {s.manual ? 'Ouvrir la page de téléchargement' : `Télécharger la ${s.version}`}
            </button>
          ) : (
            <button
              type="button"
              disabled={s.state === 'checking' || s.state === 'downloading' || s.state === 'unsupported'}
              onClick={() => checkForUpdates()}
              className="flex h-8 items-center justify-center gap-1.5 rounded-md bg-ui-panel text-[12px] text-ui-text ring-1 ring-ui-line hover:bg-ui-hover disabled:opacity-50"
            >
              <RefreshCw size={13} className={s.state === 'checking' ? 'animate-spin' : ''} /> Rechercher maintenant
            </button>
          )}

          <label className="flex cursor-pointer items-start gap-2 text-[12px] text-ui-text">
            <input type="checkbox" checked={state.auto} onChange={(e) => setAutoUpdate(e.target.checked)} className="mt-0.5 accent-[var(--color-accent)]" />
            <span className="flex flex-col">
              Mettre à jour automatiquement
              <span className="text-[11px] text-ui-faint">Recherche au lancement puis toutes les 4 heures, téléchargement en arrière-plan.</span>
            </span>
          </label>
        </div>
      )}
    </div>
  )
}
