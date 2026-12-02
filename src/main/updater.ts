import { spawn, execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import { createWriteStream, mkdirSync, writeFileSync } from 'node:fs'
import { access, constants, mkdir, readdir, readFile, rm } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { promisify } from 'node:util'
import { app, BrowserWindow, ipcMain, net, shell } from 'electron'
import type { UpdateState, UpdateStatus } from '../shared/api'
import {
  expectedHash,
  installBlocker,
  isNewer,
  parseManifest,
  pickMacZip,
  releaseVersion,
  summarizeNotes,
  UPDATE_REPO,
  type GithubRelease,
  type ReleaseAsset,
} from './updateLogic'
import { writeAtomic } from './files'

/**
 * Mises à jour automatiques.
 *
 * Motio n'est pas signé par Apple : le mécanisme standard (Squirrel.Mac, via electron-updater)
 * refuse alors d'installer quoi que ce soit. On fait donc le travail nous-mêmes :
 *  1. on interroge la dernière release GitHub (au lancement, puis toutes les 4 heures) ;
 *  2. si elle est plus récente, on télécharge l'archive .zip de l'application et on vérifie son
 *     empreinte SHA-512 (manifeste latest-mac.yml) avant de la décompresser avec `ditto` ;
 *  3. au redémarrage (ou à la fermeture de Motio), un petit script attend que Motio soit fermé,
 *     remplace le bundle .app, et relance l'application. L'ancienne version est restaurée si le
 *     remplacement échoue.
 */

const execFileAsync = promisify(execFile)

const FIRST_CHECK_DELAY = 8_000
const CHECK_INTERVAL = 4 * 60 * 60 * 1000
const API = `https://api.github.com/repos/${UPDATE_REPO.owner}/${UPDATE_REPO.repo}`

let status: UpdateStatus = { state: 'idle' }
let auto = true
let manual = false
/** Bundle .app décompressé, prêt à remplacer l'application. */
let staged: { version: string; app: string } | null = null
let installing = false
let busy = false
/** Release trouvée lors de la dernière recherche. */
let found: { release: GithubRelease; version: string; zip: ReleaseAsset | null } | null = null

const settingsPath = () => join(app.getPath('userData'), 'updates.json')
const stagingRoot = () => join(app.getPath('temp'), 'motio-update')

/** Bundle .app de l'application en cours (…/Motio.app/Contents/MacOS/Motio → …/Motio.app). */
const bundlePath = () => resolve(dirname(app.getPath('exe')), '../..')

function state(): UpdateState {
  return { current: app.getVersion(), status, auto, manual }
}

function setStatus(next: UpdateStatus): void {
  status = next
  for (const win of BrowserWindow.getAllWindows()) win.webContents.send('update:state', state())
}

async function loadSettings(): Promise<void> {
  try {
    const raw = JSON.parse(await readFile(settingsPath(), 'utf8')) as { auto?: unknown }
    if (typeof raw.auto === 'boolean') auto = raw.auto
  } catch {
    // Pas encore de réglages : mises à jour automatiques activées.
  }
}

async function saveSettings(): Promise<void> {
  await mkdir(app.getPath('userData'), { recursive: true })
  await writeAtomic(settingsPath(), JSON.stringify({ auto }))
}

/** Raison pour laquelle l'application ne peut pas se remplacer elle-même, ou `null`. */
async function cannotInstall(): Promise<string | null> {
  // En développement, le « bundle » est celui d'Electron dans node_modules : on n'y touche pas.
  if (!app.isPackaged) return 'Installation désactivée en développement.'
  if (process.platform !== 'darwin') return 'L’installation automatique n’est disponible que sur macOS.'
  const bundle = bundlePath()
  let writable = true
  try {
    await access(dirname(bundle), constants.W_OK)
    await access(bundle, constants.W_OK)
  } catch {
    writable = false
  }
  return installBlocker(bundle, writable)
}

async function fetchJson<T>(url: string): Promise<T> {
  const res = await net.fetch(url, {
    headers: { Accept: 'application/vnd.github+json', 'User-Agent': `Motio/${app.getVersion()}` },
  })
  if (res.status === 404) throw new Error('Aucune version publiée pour le moment.')
  if (res.status === 403 || res.status === 429) throw new Error('GitHub limite les requêtes : réessayez dans un moment.')
  if (!res.ok) throw new Error(`Réponse inattendue du serveur (${res.status}).`)
  return (await res.json()) as T
}

async function fetchManifest(release: GithubRelease) {
  const asset = release.assets.find((a) => a.name === 'latest-mac.yml')
  if (!asset) return null
  try {
    const res = await net.fetch(asset.browser_download_url)
    return res.ok ? parseManifest(await res.text()).files : null
  } catch {
    return null
  }
}

function message(e: unknown): string {
  if (e instanceof Error) {
    // Erreurs réseau de Chromium : « net::ERR_INTERNET_DISCONNECTED »…
    if (/net::ERR_/.test(e.message)) return 'Pas de connexion à Internet.'
    return e.message
  }
  return String(e)
}

export async function checkForUpdates(byUser = false): Promise<void> {
  if (busy || installing) return
  if (status.state === 'unsupported') {
    manual = byUser
    setStatus(status)
    return
  }
  // Une version est déjà prête : rien de plus récent à chercher avant d'avoir redémarré.
  if (staged && status.state === 'ready') {
    manual = byUser
    setStatus(status)
    return
  }
  busy = true
  manual = byUser
  setStatus({ state: 'checking' })
  try {
    const release = await fetchJson<GithubRelease>(`${API}/releases/latest`)
    const version = releaseVersion(release)
    if (!version || release.draft || release.prerelease || !isNewer(version, app.getVersion())) {
      found = null
      setStatus({ state: 'up-to-date', checkedAt: Date.now() })
      return
    }
    found = { release, version, zip: pickMacZip(release.assets, process.arch) }
    const blocker = found.zip ? await cannotInstall() : 'Aucune archive installable pour ce Mac dans cette version.'
    const notes = summarizeNotes(release.body)
    setStatus({ state: 'available', version, notes, url: release.html_url, manual: blocker !== null })
    if (blocker === null && (auto || byUser)) {
      busy = false
      await downloadUpdate()
    }
  } catch (e) {
    setStatus({ state: 'error', message: `Impossible de vérifier les mises à jour : ${message(e)}` })
  } finally {
    busy = false
  }
}

/** Télécharge, vérifie et décompresse la nouvelle version. */
export async function downloadUpdate(): Promise<void> {
  if (busy || installing || !found) return
  const { release, version, zip } = found
  const notes = summarizeNotes(release.body)
  if (!zip || (await cannotInstall()) !== null) {
    // Installation impossible ici : on ouvre la page de la version pour la télécharger à la main.
    await shell.openExternal(release.html_url)
    return
  }

  busy = true
  setStatus({ state: 'downloading', version, notes, progress: 0 })
  const dir = join(stagingRoot(), version)
  try {
    await rm(dir, { recursive: true, force: true })
    await mkdir(dir, { recursive: true })
    const expected = expectedHash(zip, await fetchManifest(release))
    if (!expected) throw new Error('la version publiée ne fournit pas d’empreinte de vérification.')

    const archive = join(dir, 'update.zip')
    const res = await net.fetch(zip.browser_download_url)
    if (!res.ok || !res.body) throw new Error(`téléchargement refusé (${res.status}).`)
    const total = Number(res.headers.get('content-length')) || zip.size || 0
    const hash = createHash(expected.algorithm)
    const out = createWriteStream(archive)
    let received = 0
    let lastSent = 0
    const reader = res.body.getReader()
    try {
      for (;;) {
        const { done, value } = await reader.read()
        if (done) break
        hash.update(value)
        if (!out.write(value)) await new Promise<void>((r) => out.once('drain', () => r()))
        received += value.byteLength
        const now = Date.now()
        if (total && now - lastSent > 150) {
          lastSent = now
          setStatus({ state: 'downloading', version, notes, progress: Math.min(1, received / total) })
        }
      }
    } finally {
      await new Promise<void>((r, j) => out.end((err?: Error | null) => (err ? j(err) : r())))
    }
    if (hash.digest(expected.encoding) !== expected.value) {
      throw new Error('l’archive téléchargée est corrompue (empreinte différente).')
    }

    const extracted = join(dir, 'app')
    await mkdir(extracted)
    // `ditto` conserve les liens symboliques des frameworks d'Electron (un simple unzip les casse).
    await execFileAsync('/usr/bin/ditto', ['-x', '-k', archive, extracted])
    const bundle = (await readdir(extracted)).find((n) => n.endsWith('.app'))
    if (!bundle) throw new Error('l’archive ne contient pas d’application.')
    const appPath = join(extracted, bundle)
    const { stdout } = await execFileAsync('/usr/bin/plutil', ['-extract', 'CFBundleShortVersionString', 'raw', '-o', '-', join(appPath, 'Contents/Info.plist')])
    if (stdout.trim() !== version) throw new Error(`l’archive contient la version ${stdout.trim()} au lieu de ${version}.`)
    await execFileAsync('/usr/bin/xattr', ['-dr', 'com.apple.quarantine', appPath]).catch(() => {})
    await rm(archive, { force: true })

    staged = { version, app: appPath }
    setStatus({ state: 'ready', version, notes })
  } catch (e) {
    await rm(dir, { recursive: true, force: true }).catch(() => {})
    setStatus({ state: 'error', message: `La mise à jour ${version} n’a pas pu être téléchargée : ${message(e)}` })
  } finally {
    busy = false
  }
}

/**
 * Lance le script qui remplacera l'application dès que Motio sera fermé. Il tourne détaché :
 * il survit à la fermeture de Motio. Synchrone, pour pouvoir être appelé pendant `will-quit`.
 */
function launchInstaller(relaunch: boolean): boolean {
  if (!staged || installing) return false
  installing = true
  mkdirSync(stagingRoot(), { recursive: true })
  const script = join(stagingRoot(), 'install.sh')
  writeFileSync(script, INSTALL_SCRIPT, { mode: 0o755 })
  const child = spawn('/bin/bash', [script, String(process.pid), bundlePath(), staged.app, relaunch ? '1' : '0'], {
    detached: true,
    stdio: 'ignore',
  })
  child.unref()
  return true
}

export async function installUpdate(): Promise<void> {
  if (launchInstaller(true)) app.quit()
}

const INSTALL_SCRIPT = `#!/bin/bash
# Remplace Motio par sa nouvelle version, une fois l'application fermée.
PID="$1"; TARGET="$2"; SOURCE="$3"; RELAUNCH="$4"
for _ in $(seq 1 600); do kill -0 "$PID" 2>/dev/null || break; sleep 0.1; done
[ -d "$SOURCE" ] || exit 1
BACKUP="\${TARGET%.app}.ancienne-version.app"
rm -rf "$BACKUP"
if mv "$TARGET" "$BACKUP"; then
  if mv "$SOURCE" "$TARGET"; then
    rm -rf "$BACKUP"
  else
    rm -rf "$TARGET"; mv "$BACKUP" "$TARGET"
  fi
fi
xattr -dr com.apple.quarantine "$TARGET" 2>/dev/null
touch "$TARGET"
[ "$RELAUNCH" = "1" ] && open "$TARGET"
rm -rf "$(dirname "$(dirname "$SOURCE")")"
exit 0
`

export function registerUpdater(): void {
  ipcMain.handle('update:state', () => state())
  ipcMain.handle('update:check', () => checkForUpdates(true))
  ipcMain.handle('update:download', () => downloadUpdate())
  ipcMain.handle('update:install', () => installUpdate())
  ipcMain.handle('update:auto', async (_e, on: boolean) => {
    auto = !!on
    await saveSettings().catch(() => {})
    setStatus(status)
    if (auto && status.state === 'available' && !status.manual) downloadUpdate()
  })

  // Une version téléchargée s'installe aussi quand on quitte Motio, sans relance.
  app.on('will-quit', () => {
    if (staged && !installing) launchInstaller(false)
  })

  void (async () => {
    await loadSettings()
    if (!app.isPackaged && !process.env.MOTIO_UPDATE_DEV) {
      setStatus({ state: 'unsupported', reason: 'Les mises à jour sont désactivées en développement.' })
      return
    }
    await rm(stagingRoot(), { recursive: true, force: true }).catch(() => {})
    setTimeout(() => {
      if (auto) void checkForUpdates()
    }, FIRST_CHECK_DELAY)
    setInterval(() => {
      if (auto) void checkForUpdates()
    }, CHECK_INTERVAL)
  })()
}
