export type GrafioMenuCommand = 'new' | 'open' | 'save' | 'saveAs' | 'export' | 'undo' | 'redo'
export type ExportFormat = 'png' | 'jpg' | 'webp' | 'svg' | 'pdf'

export interface GrafioFile {
  path: string
  data: string
}

/** API exposée par le preload sur `window.grafio`. */
export interface GrafioApi {
  platform: string
  openFile: () => Promise<GrafioFile | null>
  /** Sans `path`, demande où enregistrer. Renvoie le chemin écrit, ou `null` si annulé. */
  saveFile: (data: string, path: string | null, suggestedName: string) => Promise<string | null>
  /** Demande où exporter puis écrit le fichier. `null` si annulé. */
  exportFile: (suggestedName: string, format: ExportFormat, data: ArrayBuffer | string) => Promise<string | null>
  revealInFinder: (path: string) => void
  setTitle: (title: string, dirty: boolean) => void
  onMenu: (listener: (command: GrafioMenuCommand) => void) => () => void
}
