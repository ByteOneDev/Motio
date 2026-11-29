import { vectorize, type RasterImage, type VectorizeOptions, type VectorizeResult } from '@/engine/vectorize'

let worker: Worker | null | undefined
let nextId = 1
const pending = new Map<number, { resolve: (r: VectorizeResult) => void; reject: (e: Error) => void }>()

function getWorker(): Worker | null {
  if (worker !== undefined) return worker
  try {
    worker = new Worker(new URL('../../engine/vectorize.worker.ts', import.meta.url), { type: 'module' })
    worker.onmessage = (e: MessageEvent<{ id: number; result?: VectorizeResult; error?: string }>) => {
      const job = pending.get(e.data.id)
      if (!job) return
      pending.delete(e.data.id)
      if (e.data.result) job.resolve(e.data.result)
      else job.reject(new Error(e.data.error ?? 'Vectorisation impossible.'))
    }
    // Worker indisponible (contexte restreint) : les calculs en attente repassent sur le fil principal.
    worker.onerror = () => {
      worker?.terminate()
      worker = null
      for (const [id, job] of pending) {
        pending.delete(id)
        job.reject(new Error('retry'))
      }
    }
  } catch {
    worker = null
  }
  return worker
}

/** Vectorise dans un Web Worker (ou, à défaut, directement). */
export async function runVectorize(image: RasterImage, options: Partial<VectorizeOptions>): Promise<VectorizeResult> {
  const w = getWorker()
  if (w) {
    try {
      return await new Promise<VectorizeResult>((resolve, reject) => {
        const id = nextId++
        pending.set(id, { resolve, reject })
        w.postMessage({ id, image, options })
      })
    } catch (e) {
      if (!(e instanceof Error) || e.message !== 'retry') throw e
    }
  }
  await new Promise((r) => setTimeout(r, 0))
  return vectorize(image, options)
}

/** Charge une image et la ramène à `maxSide` pixels au plus sur son grand côté. */
export async function loadRaster(src: string, maxSide: number): Promise<RasterImage & { sourceWidth: number; sourceHeight: number }> {
  const img = new Image()
  img.crossOrigin = 'anonymous'
  img.src = src
  await img.decode()
  const sw = img.naturalWidth || 512
  const sh = img.naturalHeight || 512
  const s = Math.min(1, maxSide / Math.max(sw, sh))
  const width = Math.max(1, Math.round(sw * s))
  const height = Math.max(1, Math.round(sh * s))
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(img, 0, 0, width, height)
  const { data } = ctx.getImageData(0, 0, width, height)
  return { width, height, data, sourceWidth: sw, sourceHeight: sh }
}
