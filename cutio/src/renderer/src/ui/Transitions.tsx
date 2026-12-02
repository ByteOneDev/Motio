import { useEffect, useRef, useState } from 'react'
import { setAllTransitions, setTransition } from '../actions'
import { DEFAULT_TRANSITION, TRANSITIONS, type TransitionKind } from '../model'
import { useCutio } from '../store'

export const TRANSITION_LABELS: Record<TransitionKind, string> = {
  none: 'Coupe franche',
  fade: 'Fondu enchaîné',
  dip: 'Fondu au noir',
  slide: 'Glissement',
  zoom: 'Zoom',
  wipe: 'Volet',
  blur: 'Flou',
}

const HINTS: Record<TransitionKind, string> = {
  none: 'Passage direct, sans effet',
  fade: 'Une image se fond dans la suivante',
  dip: 'Passage par le noir',
  slide: 'La suite arrive par la droite',
  zoom: 'La suite apparaît en zoomant',
  wipe: 'La suite est dévoilée par un volet',
  blur: 'La suite sort du flou',
}

/** Petite animation CSS qui montre l'effet (deux rectangles A → B). */
export function TransitionIcon({ kind }: { kind: TransitionKind }) {
  const b: Record<TransitionKind, string> = {
    none: 'left-1/2',
    fade: 'left-0 opacity-60',
    dip: 'left-1/2 bg-black',
    slide: 'left-1/3',
    zoom: 'inset-1 scale-75',
    wipe: 'left-1/2',
    blur: 'left-0 blur-[2px] opacity-80',
  }
  return (
    <span className="relative block h-7 w-11 overflow-hidden rounded bg-sky-500/70">
      <span className={`absolute inset-y-0 right-0 rounded-sm bg-pink-500/80 ${b[kind]}`} />
    </span>
  )
}

export function TransitionPicker({ clipId, anchor, onClose }: { clipId: string; anchor: { x: number; y: number }; onClose: () => void }) {
  const clip = useCutio((s) => s.edit.main.find((c) => c.id === clipId))
  const [duration, setDuration] = useState(clip?.transition?.duration ?? DEFAULT_TRANSITION)
  const ref = useRef<HTMLDivElement>(null)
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
  if (!clip) return null
  const current = clip.transition?.kind ?? 'none'
  return (
    <div ref={ref} className="fixed z-50 w-64 rounded-lg border border-ui-line bg-ui-raised p-2 shadow-2xl" style={{ left: Math.min(anchor.x - 120, window.innerWidth - 270), bottom: window.innerHeight - anchor.y + 8 }}>
      <div className="mb-1 px-1 text-[11px] font-semibold uppercase tracking-wide text-ui-faint">Transition</div>
      <div className="grid grid-cols-2 gap-1">
        {TRANSITIONS.map((k) => (
          <button
            key={k}
            type="button"
            onClick={() => setTransition(k, clipId, duration)}
            className={`flex flex-col items-center gap-1 rounded-md p-1.5 text-[11px] ${k === current ? 'bg-accent-soft text-ui-text ring-1 ring-accent' : 'text-ui-muted hover:bg-ui-hover hover:text-ui-text'}`}
          >
            <TransitionIcon kind={k} />
            {TRANSITION_LABELS[k]}
          </button>
        ))}
      </div>
      <label className="mt-2 flex items-center gap-2 px-1 text-[11px] text-ui-muted">
        Durée
        <input
          type="range"
          min={0.2}
          max={2}
          step={0.1}
          value={duration}
          onChange={(e) => {
            const d = Number(e.target.value)
            setDuration(d)
            if (clip.transition) setTransition(clip.transition.kind, clipId, d)
          }}
          className="flex-1 accent-[var(--color-accent)]"
        />
        <span className="w-9 text-right tabular-nums">{duration.toFixed(1)} s</span>
      </label>
    </div>
  )
}

/** Panneau « Transitions » : appliquer à la coupe sélectionnée, ou à toutes. */
export function TransitionsPanel() {
  const [duration, setDuration] = useState(DEFAULT_TRANSITION)
  return (
    <div className="flex flex-col gap-2">
      <p className="text-[11px] leading-snug text-ui-faint">Cliquez pour l’appliquer à l’entrée du clip sélectionné (ou sous la tête de lecture). Le losange entre deux clips de la timeline ouvre aussi ce choix.</p>
      <label className="flex items-center gap-2 text-[11px] text-ui-muted">
        Durée
        <input type="range" min={0.2} max={2} step={0.1} value={duration} onChange={(e) => setDuration(Number(e.target.value))} className="flex-1 accent-[var(--color-accent)]" />
        <span className="w-9 text-right tabular-nums">{duration.toFixed(1)} s</span>
      </label>
      {TRANSITIONS.map((k) => (
        <div key={k} className="group flex items-center gap-2 rounded-md border border-ui-line bg-ui-raised p-1.5">
          <button type="button" onClick={() => setTransition(k, undefined, duration)} className="flex min-w-0 flex-1 items-center gap-2 text-left">
            <TransitionIcon kind={k} />
            <span className="flex min-w-0 flex-col">
              <span className="text-[12px] text-ui-text">{TRANSITION_LABELS[k]}</span>
              <span className="truncate text-[10px] text-ui-faint">{HINTS[k]}</span>
            </span>
          </button>
          <button type="button" onClick={() => setAllTransitions(k, duration)} className="hidden rounded px-1.5 py-1 text-[10px] text-ui-muted hover:bg-ui-hover hover:text-ui-text group-hover:block" title="Appliquer à toutes les coupes">
            Partout
          </button>
        </div>
      ))}
    </div>
  )
}
