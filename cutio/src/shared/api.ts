export type CutioMenuCommand = 'new' | 'open' | 'save' | 'saveAs' | 'export' | 'undo' | 'redo'

export interface CutioFile {
  path: string
  data: string
}

/** API exposée par le preload sur `window.cutio`. */
export interface CutioApi {
  platform: string
  /** Chemin d'un fichier glissé ou choisi (vide s'il n'est pas sur le disque). */
  pathForFile: (file: File) => string
  openProject: () => Promise<CutioFile | null>
  /** Sans `path`, demande où enregistrer. Renvoie le chemin écrit, ou `null` si annulé. */
  saveProject: (data: string, path: string | null, suggestedName: string) => Promise<string | null>
  readAutosave: () => Promise<string | null>
  writeAutosave: (data: string) => Promise<void>
  chooseExportPath: (suggestedName: string, ext: 'mp4' | 'webm') => Promise<string | null>
  writeExport: (path: string, data: ArrayBuffer) => Promise<void>
  revealInFinder: (path: string) => void
  /** Enregistre une voix off dans Vidéos/Cutio et renvoie son chemin. */
  saveRecording: (data: ArrayBuffer, ext: 'webm' | 'mp4') => Promise<string>
  setTitle: (title: string, dirty: boolean) => void
  onMenu: (listener: (command: CutioMenuCommand) => void) => () => void
}
