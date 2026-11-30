import { Film, Image as ImageIcon, Music, Plus, Trash2, Upload } from 'lucide-react'
import { useMemo, useRef, useState } from 'react'
import { addMedia } from '../actions'
import { ACCEPTED, importMedia } from '../media'
import { removeMedia, type MediaItem } from '../model'
import { useCutio } from '../store'

export const MEDIA_MIME = 'application/x-cutio-media'

/** Médiathèque : les rushes importés. Glisser vers la timeline, ou « + » pour ajouter à la fin. */
export function Bin({ onOpen, selected, large = false }: { onOpen?: (m: MediaItem) => void; selected?: string | null; large?: boolean }) {
  const all = useCutio((s) => s.edit.media)
  const media = useMemo(() => all.filter((m) => !m.generated), [all])
  const input = useRef<HTMLInputElement>(null)
  const [over, setOver] = useState(false)
  const [busy, setBusy] = useState(false)
  const run = async (files: File[]) => {
    setBusy(true)
    try {
      const items = await importMedia(files)
      if (items[0] && onOpen) onOpen(items[0])
    } finally {
      setBusy(false)
    }
  }
  return (
    <div
      className="flex min-h-full flex-col gap-2"
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes('Files')) return
        e.preventDefault()
        setOver(true)
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        if (!e.dataTransfer.types.includes('Files')) return
        e.preventDefault()
        setOver(false)
        run([...e.dataTransfer.files])
      }}
    >
      <button
        type="button"
        onClick={() => input.current?.click()}
        className={`flex flex-col items-center gap-1 rounded-md border border-dashed px-3 py-3 text-center ${over ? 'border-accent bg-accent-soft' : 'border-ui-line hover:border-accent/60 hover:bg-ui-hover'}`}
      >
        <Upload size={18} className="text-ui-muted" />
        <span className="text-[12px] text-ui-text">{busy ? 'Import…' : 'Importer des rushes'}</span>
        <span className="text-[10px] text-ui-faint">Vidéos, images, sons — ou glissez-les ici</span>
      </button>
      <input ref={input} type="file" multiple accept={ACCEPTED} className="hidden" onChange={(e) => (run([...(e.target.files ?? [])]), (e.target.value = ''))} />
      <div className={`grid gap-1.5 ${large ? 'grid-cols-[repeat(auto-fill,minmax(150px,1fr))]' : 'grid-cols-2'}`}>
        {media.map((m) => (
          <div
            key={m.id}
            draggable
            onDragStart={(e) => {
              e.dataTransfer.setData(MEDIA_MIME, m.id)
              e.dataTransfer.effectAllowed = 'copy'
            }}
            onClick={() => onOpen?.(m)}
            onDoubleClick={() => addMedia(m)}
            title={`${m.name} — double-clic : ajouter à la fin du montage ; glisser vers une piste`}
            className={`group relative cursor-pointer overflow-hidden rounded-md border bg-ui-raised ${selected === m.id ? 'border-accent ring-1 ring-accent' : 'border-ui-line hover:border-accent/60'} ${!m.src ? 'opacity-50' : ''}`}
          >
            <div className="flex aspect-video items-center justify-center bg-black">
              {m.thumb ? <img src={m.thumb} alt="" draggable={false} className="h-full w-full object-contain" /> : m.kind === 'audio' ? <Music size={22} className="text-emerald-300" /> : <Film size={22} className="text-ui-faint" />}
            </div>
            <div className="flex items-center gap-1 px-1.5 py-1 text-[10px] text-ui-muted">
              {m.kind === 'video' ? <Film size={11} /> : m.kind === 'image' ? <ImageIcon size={11} /> : <Music size={11} />}
              <span className="min-w-0 flex-1 truncate">{m.src ? m.name : `${m.name} (introuvable)`}</span>
              {m.kind !== 'image' && <span className="text-ui-faint">{Math.round(m.duration)} s</span>}
            </div>
            <div className="absolute right-1 top-1 hidden gap-0.5 group-hover:flex">
              <button type="button" title="Ajouter à la fin du montage" onClick={(e) => (e.stopPropagation(), addMedia(m))} className="rounded bg-black/70 p-1 text-white hover:bg-accent">
                <Plus size={12} />
              </button>
              <button
                type="button"
                title="Retirer de la médiathèque (et ses clips)"
                onClick={(e) => {
                  e.stopPropagation()
                  useCutio.getState().apply(`Retirer ${m.name}`, (ed) => removeMedia(ed, m.id))
                }}
                className="rounded bg-black/70 p-1 text-white hover:bg-red-500"
              >
                <Trash2 size={12} />
              </button>
            </div>
          </div>
        ))}
      </div>
      {media.length === 0 && <p className="py-4 text-center text-[11px] text-ui-faint">Aucun rush pour l’instant.</p>}
    </div>
  )
}
