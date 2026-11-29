import { Loader2, PenTool, X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { DEFAULT_VECTORIZE, type RasterImage, type VectorizeOptions } from '@/engine/vectorize'
import { artworkFromTrace, type Cascade, type VectorArtwork } from '@/model/vector'
import { saveArtworkAsset } from '../assets/userAssets'
import { notify } from '../toast'
import { loadRaster, runVectorize } from './runVectorize'
import { parseSvgArtwork, type SvgGrouping } from './svgImport'
import { insertArtwork, useVectorize, type VectorizeRequest } from './vectorActions'

const PRECISIONS = [
  { id: 'fast', label: 'Rapide', size: 320 },
  { id: 'normal', label: 'Normale', size: 560 },
  { id: 'fine', label: 'Fine', size: 900 },
] as const
type Precision = (typeof PRECISIONS)[number]['id']

const CASCADES: { value: Cascade; label: string; title: string }[] = [
  { value: 'none', label: 'Aucune', title: 'Tous les éléments sont là dès le début' },
  { value: 'fade', label: 'Fondu', title: 'Les éléments apparaissent l’un après l’autre en fondu' },
  { value: 'pop', label: 'Pop', title: 'Les éléments surgissent l’un après l’autre' },
  { value: 'draw', label: 'Dessin', title: 'Chaque élément se dessine, puis se remplit' },
]

/** Curseur « Détails » (0–100) → surface minimale d'un élément (échelle logarithmique). */
const minAreaFor = (detail: number) => 0.006 * Math.pow(0.004, detail / 100)

export function VectorizeDialog() {
  const request = useVectorize((s) => s.request)
  return request ? <Dialog key={request.source.name + request.source.kind} request={request} /> : null
}

function Dialog({ request }: { request: VectorizeRequest }) {
  const { source, target } = request
  const isSvg = source.kind === 'svg'
  const close = () => useVectorize.getState().close()

  const [colors, setColors] = useState(DEFAULT_VECTORIZE.colors)
  const [detail, setDetail] = useState(60)
  const [smoothing, setSmoothing] = useState(Math.round(DEFAULT_VECTORIZE.smoothing * 100))
  const [removeBackground, setRemoveBackground] = useState(true)
  const [grouping, setGrouping] = useState<VectorizeOptions['grouping']>('element')
  const [svgGrouping, setSvgGrouping] = useState<SvgGrouping>('shape')
  const [precision, setPrecision] = useState<Precision>('normal')
  const [cascade, setCascade] = useState<Cascade>('none')
  const [save, setSave] = useState(false)

  const [art, setArt] = useState<VectorArtwork | null>(null)
  const [palette, setPalette] = useState<string[]>([])
  const [skipped, setSkipped] = useState(0)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const raster = useRef<{ precision: Precision; image: RasterImage } | null>(null)
  const run = useRef(0)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  // SVG : découpage immédiat.
  useEffect(() => {
    if (source.kind !== 'svg') return
    try {
      const { artwork, skipped } = parseSvgArtwork(source.text, svgGrouping)
      setArt(artwork)
      setSkipped(skipped)
      setPalette([...new Set(artwork.elements.flatMap((e) => e.paths.map((p) => p.fill ?? p.stroke ?? '')).filter(Boolean))].slice(0, 16))
      setError(null)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    }
  }, [source, svgGrouping])

  // Image : vectorisation (dans un Worker), relancée quand un réglage change.
  useEffect(() => {
    if (source.kind !== 'raster') return
    const id = ++run.current
    setBusy(true)
    const timer = setTimeout(async () => {
      try {
        if (raster.current?.precision !== precision) {
          const size = PRECISIONS.find((p) => p.id === precision)!.size
          raster.current = { precision, image: await loadRaster(source.src, size) }
        }
        const result = await runVectorize(raster.current.image, {
          colors,
          minArea: minAreaFor(detail),
          smoothing: smoothing / 100,
          removeBackground,
          grouping,
        })
        if (id !== run.current) return
        setArt(artworkFromTrace(result))
        setPalette(result.palette)
        setError(result.elements.length ? null : 'Aucune forme trouvée : essayez de garder le fond ou d’augmenter les couleurs.')
      } catch (e) {
        if (id === run.current) setError(`Vectorisation impossible : ${e instanceof Error ? e.message : String(e)}`)
      } finally {
        if (id === run.current) setBusy(false)
      }
    }, 220)
    return () => clearTimeout(timer)
  }, [source, colors, detail, smoothing, removeBackground, grouping, precision])

  const count = art?.elements.length ?? 0
  const create = async () => {
    if (!art || !count) return
    const n = insertArtwork(art, source.name, target, cascade)
    if (save) await saveArtworkAsset(source.name, art)
    close()
    notify(`${n} élément${n > 1 ? 's' : ''} créé${n > 1 ? 's' : ''} : chacun est un calque à animer`)
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-[2px]" onPointerDown={(e) => e.target === e.currentTarget && close()}>
      <div className="flex h-[min(720px,calc(100vh-40px))] w-[min(940px,calc(100vw-32px))] flex-col rounded-xl border border-ui-line bg-ui-panel shadow-2xl">
        <header className="flex items-center justify-between border-b border-ui-line px-4 py-3">
          <h2 className="flex min-w-0 items-center gap-2 text-[14px] font-semibold">
            <PenTool size={16} className="text-accent" />
            <span className="truncate">
              {isSvg ? 'Séparer les éléments' : 'Vectoriser'} · {source.name}
            </span>
          </h2>
          <button type="button" onClick={close} className="rounded p-1 text-ui-muted hover:bg-ui-hover hover:text-ui-text" title="Fermer (Échap)">
            <X size={16} />
          </button>
        </header>

        <div className="grid min-h-0 flex-1 grid-cols-[1fr_272px]">
          <div className="relative min-h-0 border-r border-ui-line p-3">
            <Preview art={art} original={source.kind === 'raster' ? source.src : null} />
            {busy && (
              <span className="absolute right-5 top-5 flex items-center gap-1.5 rounded-md bg-black/70 px-2 py-1 text-[11px] text-white">
                <Loader2 size={12} className="animate-spin" /> Calcul…
              </span>
            )}
          </div>

          <div className="flex min-h-0 flex-col gap-4 overflow-y-auto p-4">
            {source.kind === 'raster' ? (
              <>
                <Control label="Couleurs" value={`${colors}`}>
                  <Range value={colors} min={2} max={16} onChange={setColors} />
                </Control>
                <Control label="Détails" value={detail < 34 ? 'Peu' : detail < 67 ? 'Moyen' : 'Beaucoup'}>
                  <Range value={detail} min={0} max={100} onChange={setDetail} />
                </Control>
                <Control label="Lissage" value={`${smoothing} %`}>
                  <Range value={smoothing} min={0} max={100} onChange={setSmoothing} />
                </Control>
                <Control label="Précision">
                  <Choice value={precision} onChange={setPrecision} options={PRECISIONS.map((p) => ({ value: p.id, label: p.label }))} />
                </Control>
                <Control label="Découpage">
                  <Choice
                    value={grouping}
                    onChange={setGrouping}
                    options={[
                      { value: 'element', label: 'Chaque forme', title: 'Un calque par zone d’un seul tenant' },
                      { value: 'color', label: 'Par couleur', title: 'Un calque par couleur' },
                    ]}
                  />
                </Control>
                <Check checked={removeBackground} onChange={setRemoveBackground}>
                  Retirer le fond
                  <span className="block text-[11px] text-ui-faint">Couleur qui touche les bords de l’image</span>
                </Check>
              </>
            ) : (
              <Control label="Découpage">
                <Choice
                  value={svgGrouping}
                  onChange={setSvgGrouping}
                  options={[
                    { value: 'shape', label: 'Chaque forme', title: 'Un calque par tracé du SVG' },
                    { value: 'group', label: 'Chaque groupe', title: 'Un calque par groupe de premier niveau (calques d’Illustrator, de Figma…)' },
                  ]}
                />
              </Control>
            )}

            <div className="h-px bg-ui-line" />
            <Control label="Apparition">
              <Choice value={cascade} onChange={setCascade} options={CASCADES} />
            </Control>
            <Check checked={save} onChange={setSave}>
              Ajouter à Mes assets
              <span className="block text-[11px] text-ui-faint">Pour le réutiliser dans d’autres projets</span>
            </Check>

            <div className="mt-auto flex flex-col gap-2 rounded-lg bg-ui-raised p-3">
              <span className="text-[12px] text-ui-text">
                <b className="text-[15px] tabular-nums">{count}</b> élément{count > 1 ? 's' : ''} séparé{count > 1 ? 's' : ''}
              </span>
              {palette.length > 0 && (
                <div className="flex flex-wrap gap-1">
                  {palette.map((c) => (
                    <span key={c} title={c} className="h-4 w-4 rounded-sm ring-1 ring-black/40" style={{ background: c }} />
                  ))}
                </div>
              )}
              {skipped > 0 && <span className="text-[11px] text-amber-300">{skipped} élément{skipped > 1 ? 's' : ''} non pris en charge (textes, images intégrées…)</span>}
              {count > 120 && <span className="text-[11px] text-amber-300">Beaucoup de calques : baissez « Détails » ou découpez par couleur.</span>}
              {error && <span className="text-[11px] text-red-300">{error}</span>}
            </div>
          </div>
        </div>

        <footer className="flex items-center justify-between gap-3 border-t border-ui-line px-4 py-3">
          <span className="text-[11px] text-ui-faint">Survolez l’aperçu pour voir chaque élément séparément.</span>
          <div className="flex gap-2">
            <button type="button" onClick={close} className="h-8 rounded-md bg-ui-raised px-3 text-[12px] text-ui-text hover:bg-ui-hover">
              Annuler
            </button>
            <button
              type="button"
              disabled={!count || busy}
              onClick={create}
              className="h-8 rounded-md bg-accent px-4 text-[12px] font-medium text-white hover:brightness-110 disabled:opacity-50"
            >
              {target.kind === 'replace' ? `Remplacer l’image par ${count} calque${count > 1 ? 's' : ''}` : `Créer ${count} calque${count > 1 ? 's' : ''}`}
            </button>
          </div>
        </footer>
      </div>
    </div>
  )
}

/** Aperçu du résultat ; l'élément survolé est mis en évidence, les autres s'estompent. */
function Preview({ art, original }: { art: VectorArtwork | null; original: string | null }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const [hover, setHover] = useState<number | null>(null)
  const [showOriginal, setShowOriginal] = useState(false)
  const paths = useMemo(() => art?.elements.map((e) => e.paths.map((p) => ({ ...p, path: new Path2D(p.d) }))) ?? [], [art])
  const layout = useRef({ s: 1, ox: 0, oy: 0 })

  useEffect(() => setHover(null), [art])

  useEffect(() => {
    const canvas = ref.current
    if (!canvas) return
    const draw = () => {
      const dpr = window.devicePixelRatio || 1
      const cw = canvas.clientWidth
      const ch = canvas.clientHeight
      canvas.width = Math.max(1, Math.round(cw * dpr))
      canvas.height = Math.max(1, Math.round(ch * dpr))
      const ctx = canvas.getContext('2d')!
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.clearRect(0, 0, cw, ch)
      if (!art) return
      const s = Math.min((cw - 24) / art.width, (ch - 24) / art.height)
      const ox = (cw - art.width * s) / 2
      const oy = (ch - art.height * s) / 2
      layout.current = { s, ox, oy }
      ctx.translate(ox, oy)
      ctx.scale(s, s)
      ctx.lineJoin = 'round'
      ctx.lineCap = 'round'
      paths.forEach((el, i) => {
        ctx.globalAlpha = hover === null || hover === i ? 1 : 0.18
        for (const p of el) {
          if (p.fill) {
            ctx.fillStyle = p.fill
            ctx.fill(p.path, p.fillRule)
          }
          if (p.stroke && p.strokeWidth > 0) {
            ctx.strokeStyle = p.stroke
            ctx.lineWidth = p.strokeWidth
            ctx.stroke(p.path)
          }
        }
      })
      if (hover !== null && paths[hover]) {
        ctx.globalAlpha = 1
        ctx.strokeStyle = '#7c5cff'
        ctx.lineWidth = 2 / s
        ctx.setLineDash([5 / s, 3 / s])
        for (const p of paths[hover]) ctx.stroke(p.path)
      }
    }
    draw()
    const ro = new ResizeObserver(draw)
    ro.observe(canvas)
    return () => ro.disconnect()
  }, [art, paths, hover])

  const probe = useMemo(() => document.createElement('canvas').getContext('2d')!, [])
  const onMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!art) return
    const r = e.currentTarget.getBoundingClientRect()
    const { s, ox, oy } = layout.current
    const x = (e.clientX - r.left - ox) / s
    const y = (e.clientY - r.top - oy) / s
    // Du dessus vers le dessous : l'élément visible sous le curseur.
    for (let i = paths.length - 1; i >= 0; i--) {
      for (const p of paths[i]) {
        probe.lineWidth = Math.max(p.strokeWidth, 3 / s)
        if ((p.fill && probe.isPointInPath(p.path, x, y, p.fillRule)) || (p.stroke && probe.isPointInStroke(p.path, x, y))) {
          setHover(i)
          return
        }
      }
    }
    setHover(null)
  }

  return (
    <div className="relative h-full overflow-hidden rounded-lg bg-[repeating-conic-gradient(#20232c_0_25%,#181a21_0_50%)] bg-[length:16px_16px]">
      <canvas ref={ref} className="h-full w-full" onMouseMove={onMove} onMouseLeave={() => setHover(null)} />
      {showOriginal && original && <img src={original} alt="" className="pointer-events-none absolute inset-3 h-[calc(100%-24px)] w-[calc(100%-24px)] object-contain" />}
      {hover !== null && art?.elements[hover] && (
        <span className="pointer-events-none absolute bottom-3 left-3 rounded bg-black/75 px-2 py-1 text-[11px] text-white">{art.elements[hover].name}</span>
      )}
      {original && (
        <button
          type="button"
          onPointerDown={() => setShowOriginal(true)}
          onPointerUp={() => setShowOriginal(false)}
          onPointerLeave={() => setShowOriginal(false)}
          className="absolute bottom-3 right-3 rounded bg-black/70 px-2 py-1 text-[11px] text-white hover:bg-black/90"
          title="Maintenir pour comparer avec l’image d’origine"
        >
          Maintenir : original
        </button>
      )}
    </div>
  )
}

function Control({ label, value, children }: { label: string; value?: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center justify-between">
        <span className="text-[11px] font-medium uppercase tracking-wide text-ui-faint">{label}</span>
        {value && <span className="text-[11px] text-ui-muted tabular-nums">{value}</span>}
      </div>
      {children}
    </div>
  )
}

function Range({ value, min, max, onChange }: { value: number; min: number; max: number; onChange: (v: number) => void }) {
  return <input type="range" min={min} max={max} value={value} onChange={(e) => onChange(Number(e.target.value))} className="w-full accent-[var(--color-accent)]" />
}

function Choice<T extends string>({ value, options, onChange }: { value: T; options: { value: T; label: string; title?: string }[]; onChange: (v: T) => void }) {
  return (
    <div className="flex h-7 rounded-md bg-ui-raised p-0.5">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          title={o.title}
          onClick={() => onChange(o.value)}
          className={`flex-1 rounded text-[11px] ${o.value === value ? 'bg-ui-hover text-ui-text' : 'text-ui-muted hover:text-ui-text'}`}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

function Check({ checked, onChange, children }: { checked: boolean; onChange: (v: boolean) => void; children: ReactNode }) {
  return (
    <label className="flex cursor-pointer items-start gap-2 text-[12px] text-ui-text">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="mt-0.5 accent-[var(--color-accent)]" />
      <span>{children}</span>
    </label>
  )
}
