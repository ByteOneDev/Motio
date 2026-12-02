/** Commandes envoyées par le menu natif de l'application. */
export type MenuCommand = 'projects' | 'new' | 'open' | 'save' | 'saveAs' | 'export'

export interface OpenedFile {
  path: string
  data: string
}

export interface AutosaveData {
  data: string
  /** Fichier .motio d'origine du projet, s'il a déjà été enregistré. */
  path: string | null
  /** Vrai si la sauvegarde automatique contient des modifications absentes du fichier. */
  dirty: boolean
}

export interface CaptureSource {
  id: string
  name: string
  /** Miniature (URL data). */
  thumbnail: string
  kind: 'screen' | 'window'
}

/** Projet de la bibliothèque (écran « Projets »). */
export interface LibraryEntry {
  path: string
  name: string
  width: number
  height: number
  duration: number
  /** Dernière ouverture ou modification dans Motio (ms depuis l'époque Unix). */
  usedAt: number
  /** Le fichier existe encore sur le disque. */
  exists: boolean
  /**
   * Planche de miniatures (URL data JPEG) : THUMB_FRAMES images 16:9 côte à côte, prises à
   * intervalles réguliers. Survoler la carte fait défiler le projet.
   */
  thumbnail: string | null
}

/** Ce que l'interface sait d'un projet ouvert, pour mettre la bibliothèque à jour. */
export interface LibraryTouch {
  path: string
  name: string
  width: number
  height: number
  duration: number
  /** `undefined` : garder la miniature existante. */
  thumbnail?: string
}

export const THUMB_FRAMES = 6

/**
 * « Mes assets » : images, SVG et dessins vectorisés réutilisables dans tous les projets.
 * `image` : URL data ; `svg` : texte du fichier ; `vector` : dessin découpé (JSON).
 */
export type UserAssetKind = 'image' | 'svg' | 'vector'

export interface UserAssetInfo {
  id: string
  name: string
  kind: UserAssetKind
  width: number
  height: number
  createdAt: number
  /** Aperçu (URL data PNG). */
  thumbnail: string | null
}

export interface UserAssetInput {
  name: string
  kind: UserAssetKind
  width: number
  height: number
  thumbnail: string | null
  data: string
}

/** État du système de mise à jour, diffusé par le processus principal. */
export type UpdateStatus =
  | { state: 'idle' }
  /** Mises à jour impossibles ici (développement, application lancée depuis l'image disque…). */
  | { state: 'unsupported'; reason: string }
  | { state: 'checking' }
  | { state: 'up-to-date'; checkedAt: number }
  /** Nouvelle version trouvée. `manual` : elle doit être téléchargée à la main (page de la version). */
  | { state: 'available'; version: string; notes: string; url: string; manual: boolean }
  | { state: 'downloading'; version: string; notes: string; progress: number }
  /** Téléchargée et vérifiée : installée au prochain redémarrage. */
  | { state: 'ready'; version: string; notes: string }
  | { state: 'error'; message: string }

export interface UpdateState {
  /** Version installée. */
  current: string
  status: UpdateStatus
  /** Rechercher, télécharger et installer automatiquement. */
  auto: boolean
  /** Vrai si la dernière recherche a été demandée par l'utilisateur (afficher le résultat). */
  manual: boolean
}

export type ExportKind = 'mp4' | 'webm' | 'png' | 'srt' | 'folder'

/** API exposée par le preload sur `window.motio`. */
export interface MotioApi {
  platform: string
  /** Chemin sur le disque d'un fichier glissé ou choisi (vide s'il n'existe pas sur le disque). */
  pathForFile: (file: File) => string

  /** Ouvre un projet (boîte de dialogue). `null` si l'utilisateur annule. */
  openProject: () => Promise<OpenedFile | null>
  /** Enregistre ; sans `path`, demande où. Renvoie le chemin écrit, ou `null` si annulé. */
  saveProject: (data: string, path: string | null, suggestedName: string) => Promise<string | null>
  readAutosave: () => Promise<AutosaveData | null>
  /** Kit de marque (JSON), partagé par tous les projets. */
  readBrand: () => Promise<string | null>
  writeBrand: (data: string) => Promise<void>
  /** Projet ouvert depuis le Finder au lancement de l'application (double-clic sur un .motio). */
  takePendingFile: () => Promise<OpenedFile | null>
  /** Projet ouvert depuis le Finder alors que l'application tourne déjà. */
  onOpenFile: (listener: (file: OpenedFile) => void) => () => void
  writeAutosave: (save: AutosaveData) => Promise<void>

  /** Projets récents, du plus récent au plus ancien. */
  listProjects: () => Promise<LibraryEntry[]>
  /** Ouvre un projet de la bibliothèque. Échoue si le fichier a disparu. */
  openProjectAt: (path: string) => Promise<OpenedFile>
  /** Crée le fichier d'un nouveau projet dans Documents/Motio et renvoie son chemin. */
  createProjectFile: (data: string, name: string) => Promise<string>
  /** Ajoute ou met à jour un projet dans la bibliothèque. */
  touchProject: (entry: LibraryTouch) => Promise<void>
  removeFromLibrary: (path: string) => Promise<void>
  /** Place le fichier dans la corbeille et le retire de la bibliothèque. */
  trashProject: (path: string) => Promise<void>
  /** Copie le projet à côté de l'original et renvoie le chemin de la copie. */
  duplicateProject: (path: string) => Promise<string>

  listUserAssets: () => Promise<UserAssetInfo[]>
  readUserAsset: (id: string) => Promise<string>
  addUserAsset: (asset: UserAssetInput) => Promise<UserAssetInfo>
  removeUserAsset: (id: string) => Promise<void>
  renameUserAsset: (id: string, name: string) => Promise<void>

  getUpdateState: () => Promise<UpdateState>
  checkForUpdates: () => Promise<void>
  /** Télécharge la version trouvée (ou ouvre sa page si l'installation automatique est impossible). */
  downloadUpdate: () => Promise<void>
  /** Redémarre Motio sur la nouvelle version. */
  installUpdate: () => Promise<void>
  setAutoUpdate: (auto: boolean) => Promise<void>
  onUpdateState: (listener: (state: UpdateState) => void) => () => void

  /** Demande où exporter un fichier ; `folder` pour une séquence d'images. */
  chooseExportPath: (suggestedName: string, kind: ExportKind) => Promise<string | null>
  /** Écrit un fichier d'export. Seuls les emplacements choisis via `chooseExportPath` sont autorisés. */
  writeExport: (path: string, data: ArrayBuffer, fileInFolder?: string) => Promise<void>
  revealInFinder: (path: string) => void

  /** Point rouge de la fenêtre (modifications non enregistrées) et nom du fichier. */
  /** Écrans et fenêtres enregistrables ; `status` = autorisation macOS d'enregistrement de l'écran. */
  captureSources: () => Promise<{ status: string; sources: CaptureSource[] }>
  selectCaptureSource: (id: string) => Promise<void>
  requestMicAccess: () => Promise<boolean>
  openCaptureSettings: () => Promise<void>
  /** Active / désactive le raccourci global ⇧⌘2 qui arrête l'enregistrement. */
  setStopShortcut: (on: boolean) => Promise<void>
  onStopShortcut: (listener: () => void) => () => void
  minimizeWindow: () => void
  /** Enregistre la capture dans Vidéos/Motio et renvoie son chemin. */
  saveRecording: (data: ArrayBuffer, ext: 'webm' | 'mp4', kind: 'screen' | 'voice') => Promise<string>

  setDocumentState: (state: { dirty: boolean; path: string | null; title: string }) => void
  onMenu: (listener: (command: MenuCommand) => void) => () => void
}

/** URL servie par le processus principal pour lire un média local (vidéos). */
export const MEDIA_SCHEME = 'motio-media'

export function mediaUrl(path: string): string {
  return `${MEDIA_SCHEME}://file/?p=${encodeURIComponent(path)}`
}
