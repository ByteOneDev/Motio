import { notify } from '@/ui/toast'
import type { ExportFormat } from '../../shared/api'

const MIME: Record<ExportFormat, string> = { png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp', svg: 'image/svg+xml', pdf: 'application/pdf' }

/** Enregistre un export : boîte de dialogue dans l'application, téléchargement dans le navigateur. */
export async function saveExport(name: string, format: ExportFormat, data: ArrayBuffer | Uint8Array | string): Promise<void> {
  try {
    const api = window.grafio
    if (api) {
      const payload = typeof data === 'string' ? data : data instanceof Uint8Array ? (data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer) : data
      const path = await api.exportFile(name, format, payload)
      if (path) notify(`Exporté : ${path.split('/').pop()}`)
      return
    }
    const blob = new Blob([typeof data === 'string' ? data : (data as BlobPart)], { type: MIME[format] })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `${name}.${format}`
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 10_000)
  } catch (e) {
    notify(`Export impossible : ${e instanceof Error ? e.message : String(e)}`, 'error')
  }
}

export async function canvasBytes(canvas: HTMLCanvasElement | OffscreenCanvas, format: 'png' | 'jpg' | 'webp', quality = 0.92): Promise<ArrayBuffer> {
  const type = MIME[format]
  const blob = canvas instanceof OffscreenCanvas ? await canvas.convertToBlob({ type, quality }) : await new Promise<Blob>((r, j) => canvas.toBlob((b) => (b ? r(b) : j(new Error('Image vide'))), type, quality))
  return blob.arrayBuffer()
}

/** Choisit un fichier image sur le disque et renvoie son URL data. */
export function pickImage(accept = 'image/png,image/jpeg,image/gif,image/webp,image/svg+xml'): Promise<{ name: string; src: string; file: File } | null> {
  return new Promise((resolve) => {
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = accept
    input.onchange = () => {
      const file = input.files?.[0]
      if (!file) return resolve(null)
      const r = new FileReader()
      r.onload = () => resolve({ name: file.name.replace(/\.[^.]+$/, ''), src: String(r.result), file })
      r.readAsDataURL(file)
    }
    input.click()
  })
}
