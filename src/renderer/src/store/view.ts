import { create } from 'zustand'

/**
 * État d'affichage du canevas (hors historique et hors fichier projet).
 * La composition est centrée dans le viewport puis décalée de (panX, panY) pixels écran.
 */
export type Screen = 'projects' | 'editor'

export interface ViewState {
  /** Écran affiché : la bibliothèque de projets (au lancement) ou l'éditeur. */
  screen: Screen
  /** Un projet a été ouvert ou créé pendant cette session : l'éditeur peut être rouvert tel quel. */
  hasSession: boolean
  /** Fenêtre « Nouveau projet » ouverte. */
  newProjectOpen: boolean
  /** Format présélectionné dans cette fenêtre (identifiant de FORMATS). */
  newProjectFormat: string | null
  /** En mode « ajuster », le zoom suit la taille de la fenêtre. */
  fit: boolean
  zoom: number
  /** Zoom qui fait tenir la composition dans le viewport (calculé par le canevas). */
  fitZoom: number
  panX: number
  panY: number
  /** Barre d'espace maintenue : glisser sur le canevas déplace la vue. */
  spaceHeld: boolean
  /** Vrai si la vue a été déplacée pendant l'appui : relâcher l'espace ne lance alors pas la lecture. */
  spacePanned: boolean
  /** Fenêtre d'export ouverte : les raccourcis de l'éditeur sont suspendus. */
  exportOpen: boolean
  /** Aimantation (canevas et timeline). */
  snapping: boolean
  /** Zoom horizontal de la timeline (1 = toute la durée visible). */
  timelineZoom: number
  setExportOpen: (open: boolean) => void
  setScreen: (screen: Screen) => void
  setNewProjectOpen: (open: boolean, formatId?: string) => void
  setView: (v: Partial<Pick<ViewState, 'fit' | 'zoom' | 'fitZoom' | 'panX' | 'panY' | 'spaceHeld' | 'spacePanned' | 'snapping' | 'timelineZoom'>>) => void
  fitToScreen: () => void
  zoomTo: (zoom: number) => void
}

export const useView = create<ViewState>()((set) => ({
  screen: 'projects',
  hasSession: false,
  newProjectOpen: false,
  newProjectFormat: null,
  fit: true,
  zoom: 1,
  fitZoom: 1,
  panX: 0,
  panY: 0,
  spaceHeld: false,
  spacePanned: false,
  exportOpen: false,
  snapping: true,
  timelineZoom: 1,
  setExportOpen: (exportOpen) => set({ exportOpen }),
  setScreen: (screen) => set(screen === 'editor' ? { screen, hasSession: true } : { screen }),
  setNewProjectOpen: (newProjectOpen, formatId) => set({ newProjectOpen, newProjectFormat: formatId ?? null }),
  setView: (v) => set(v),
  fitToScreen: () => set({ fit: true, panX: 0, panY: 0 }),
  zoomTo: (zoom) => set({ fit: false, zoom, panX: 0, panY: 0 }),
}))

export function effectiveZoom(v: Pick<ViewState, 'fit' | 'zoom' | 'fitZoom'>): number {
  return v.fit ? v.fitZoom : v.zoom
}
