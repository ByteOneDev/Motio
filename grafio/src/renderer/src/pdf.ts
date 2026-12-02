/**
 * PDF minimal : une image JPEG par page, à la taille de la page (en points, 1 pt = 1/72 po).
 * Suffisant pour imprimer ou envoyer une mise en page ; le texte n'est pas sélectionnable.
 */

export interface PdfPage {
  /** Taille de la page, en points. */
  width: number
  height: number
  /** Image JPEG de la page et sa taille en pixels. */
  jpeg: Uint8Array
  pixelWidth: number
  pixelHeight: number
}

const encoder = new TextEncoder()

export function buildPdf(pages: PdfPage[]): Uint8Array {
  const chunks: Uint8Array[] = []
  const offsets: number[] = []
  let length = 0
  const push = (part: string | Uint8Array) => {
    const bytes = typeof part === 'string' ? encoder.encode(part) : part
    chunks.push(bytes)
    length += bytes.length
  }
  const object = (id: number, body: (string | Uint8Array)[]) => {
    offsets[id] = length
    push(`${id} 0 obj\n`)
    body.forEach(push)
    push('\nendobj\n')
  }

  push('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n')
  // 1 : catalogue, 2 : arbre des pages, puis 3 objets par page (page, contenu, image).
  const pageIds = pages.map((_, i) => 3 + i * 3)
  object(1, ['<< /Type /Catalog /Pages 2 0 R >>'])
  object(2, [`<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pages.length} >>`])
  pages.forEach((p, i) => {
    const pageId = pageIds[i]
    const w = p.width.toFixed(2)
    const h = p.height.toFixed(2)
    const content = `q ${w} 0 0 ${h} 0 0 cm /Im0 Do Q`
    object(pageId, [`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${w} ${h}] /Resources << /XObject << /Im0 ${pageId + 2} 0 R >> >> /Contents ${pageId + 1} 0 R >>`])
    object(pageId + 1, [`<< /Length ${content.length} >>\nstream\n${content}\nendstream`])
    object(pageId + 2, [
      `<< /Type /XObject /Subtype /Image /Width ${p.pixelWidth} /Height ${p.pixelHeight} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${p.jpeg.length} >>\nstream\n`,
      p.jpeg,
      '\nendstream',
    ])
  })

  const count = 3 + pages.length * 3
  const xref = length
  push(`xref\n0 ${count}\n0000000000 65535 f \n`)
  for (let id = 1; id < count; id++) push(`${String(offsets[id]).padStart(10, '0')} 00000 n \n`)
  push(`trailer\n<< /Size ${count} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`)

  const out = new Uint8Array(length)
  let at = 0
  for (const c of chunks) {
    out.set(c, at)
    at += c.length
  }
  return out
}
