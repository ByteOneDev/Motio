/**
 * Logique pure du système de mise à jour (sans Electron), testée par updateLogic.test.ts.
 *
 * Les versions sont publiées comme « releases » GitHub par le workflow .github/workflows/release.yml :
 * electron-builder y dépose l'image disque, une archive .zip de l'application et le manifeste
 * latest-mac.yml qui donne l'empreinte SHA-512 de chaque fichier.
 */

/** Dépôt où sont publiées les versions (doit correspondre à `publish` dans electron-builder.yml). */
export const UPDATE_REPO = { owner: 'ByteOneDev', repo: 'Motio' }

export interface ReleaseAsset {
  name: string
  browser_download_url: string
  size: number
  /** Empreinte calculée par GitHub, ex. « sha256:9f86d0… » (absente sur les anciennes versions). */
  digest?: string | null
}

export interface GithubRelease {
  tag_name: string
  name: string | null
  body: string | null
  html_url: string
  draft: boolean
  prerelease: boolean
  assets: ReleaseAsset[]
}

interface Version {
  parts: [number, number, number]
  pre: string | null
}

/** « v1.2.3 », « 1.2.3-beta.1 »… → numéros. `null` si ce n'est pas une version. */
export function parseVersion(text: string): Version | null {
  const m = /^v?(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/.exec(text.trim())
  if (!m) return null
  return { parts: [Number(m[1]), Number(m[2]), Number(m[3])], pre: m[4] ?? null }
}

/** Négatif si a < b, positif si a > b, 0 si égales (règles semver, préversions comprises). */
export function compareVersions(a: string, b: string): number {
  const va = parseVersion(a)
  const vb = parseVersion(b)
  if (!va || !vb) throw new Error(`Version invalide : ${!va ? a : b}`)
  for (let i = 0; i < 3; i++) if (va.parts[i] !== vb.parts[i]) return va.parts[i] - vb.parts[i]
  if (va.pre === vb.pre) return 0
  // Une préversion passe avant la version finale : 1.0.0-beta < 1.0.0.
  if (va.pre === null) return 1
  if (vb.pre === null) return -1
  const pa = va.pre.split('.')
  const pb = vb.pre.split('.')
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    if (pa[i] === undefined) return -1
    if (pb[i] === undefined) return 1
    const na = /^\d+$/.test(pa[i]) ? Number(pa[i]) : NaN
    const nb = /^\d+$/.test(pb[i]) ? Number(pb[i]) : NaN
    if (!Number.isNaN(na) && !Number.isNaN(nb)) {
      if (na !== nb) return na - nb
    } else if (pa[i] !== pb[i]) {
      if (!Number.isNaN(na)) return -1
      if (!Number.isNaN(nb)) return 1
      return pa[i] < pb[i] ? -1 : 1
    }
  }
  return 0
}

export function isNewer(candidate: string, current: string): boolean {
  return parseVersion(candidate) !== null && compareVersions(candidate, current) > 0
}

/** Version publiée par une release (« v0.2.0 » → « 0.2.0 »). */
export function releaseVersion(release: Pick<GithubRelease, 'tag_name'>): string | null {
  return parseVersion(release.tag_name) ? release.tag_name.replace(/^v/, '') : null
}

/**
 * Archive de l'application à installer. electron-builder nomme l'archive Apple Silicon
 * « Motio-1.2.3-arm64-mac.zip » et l'archive Intel « Motio-1.2.3-mac.zip ».
 */
export function pickMacZip(assets: ReleaseAsset[], arch: string): ReleaseAsset | null {
  const zips = assets.filter((a) => /\.zip$/i.test(a.name) && /(mac|darwin|osx)/i.test(a.name))
  const archOf = (name: string) => (/universal/i.test(name) ? 'universal' : /arm64|aarch64/i.test(name) ? 'arm64' : 'x64')
  return zips.find((a) => archOf(a.name) === arch) ?? zips.find((a) => archOf(a.name) === 'universal') ?? null
}

export interface ManifestFile {
  url: string
  sha512: string
  size: number | null
}

/**
 * Lit le manifeste latest-mac.yml d'electron-builder. Son format est fixe et simple, ce qui évite
 * d'embarquer un analyseur YAML complet :
 *
 *   version: 1.2.3
 *   files:
 *     - url: Motio-1.2.3-arm64-mac.zip
 *       sha512: base64…
 *       size: 123456
 */
export function parseManifest(text: string): { version: string | null; files: ManifestFile[] } {
  let version: string | null = null
  const files: ManifestFile[] = []
  let current: Partial<ManifestFile> | null = null
  let inFiles = false
  const unquote = (v: string) => v.trim().replace(/^(['"])(.*)\1$/, '$2')

  for (const line of text.split(/\r?\n/)) {
    if (!line.trim() || line.trim().startsWith('#')) continue
    const top = /^([A-Za-z0-9_]+):\s*(.*)$/.exec(line)
    if (top) {
      inFiles = top[1] === 'files'
      if (top[1] === 'version') version = unquote(top[2])
      continue
    }
    if (!inFiles) continue
    const item = /^\s*-\s+([A-Za-z0-9_]+):\s*(.*)$/.exec(line)
    const field = item ?? /^\s+([A-Za-z0-9_]+):\s*(.*)$/.exec(line)
    if (!field) continue
    if (item) {
      current = {}
      files.push(current as ManifestFile)
    }
    if (!current) continue
    const [, key, value] = field
    if (key === 'url') current.url = unquote(value)
    else if (key === 'sha512') current.sha512 = unquote(value)
    else if (key === 'size') current.size = Number(unquote(value)) || null
  }
  return { version, files: files.filter((f) => f.url && f.sha512).map((f) => ({ ...f, size: f.size ?? null })) }
}

export interface ExpectedHash {
  algorithm: 'sha512' | 'sha256'
  /** Empreinte attendue, en base64 (sha512, format electron-builder) ou en hexadécimal (sha256, GitHub). */
  value: string
  encoding: 'base64' | 'hex'
}

/** Empreinte à vérifier pour une archive : celle du manifeste, sinon celle calculée par GitHub. */
export function expectedHash(asset: ReleaseAsset, manifest: ManifestFile[] | null): ExpectedHash | null {
  const fromManifest = manifest?.find((f) => f.url === asset.name || decodeURIComponent(f.url) === asset.name)
  if (fromManifest) return { algorithm: 'sha512', value: fromManifest.sha512, encoding: 'base64' }
  const m = /^sha256:([0-9a-f]{64})$/i.exec(asset.digest ?? '')
  if (m) return { algorithm: 'sha256', value: m[1].toLowerCase(), encoding: 'hex' }
  return null
}

/** Notes de version raccourcies pour l'interface (Markdown simplifié en texte). */
export function summarizeNotes(body: string | null, max = 700): string {
  const text = (body ?? '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/\r/g, '')
    .split('\n')
    .map((l) =>
      l
        .replace(/^#{1,6}\s*/, '')
        .replace(/^\s*[*-]\s+/, '• ')
        .replace(/\*\*(.+?)\*\*/g, '$1')
        .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
        .trimEnd(),
    )
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
  return text.length > max ? `${text.slice(0, max).trimEnd()}…` : text
}

/**
 * Peut-on remplacer l'application en place ? Elle doit être un bundle .app installé dans un
 * dossier inscriptible, et non lancée depuis l'image disque ou depuis la « translocation »
 * de macOS (application téléchargée jamais déplacée). Renvoie la raison sinon.
 */
export function installBlocker(bundlePath: string, writable: boolean): string | null {
  if (!bundlePath.endsWith('.app')) return 'Motio ne tourne pas depuis une application installée.'
  if (bundlePath.includes('/AppTranslocation/') || bundlePath.startsWith('/Volumes/')) {
    return 'Glissez Motio dans le dossier Applications pour activer les mises à jour automatiques.'
  }
  if (!writable) return 'Motio n’a pas le droit de remplacer son application (dossier en lecture seule).'
  return null
}
