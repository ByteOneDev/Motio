import { useEffect } from 'react'
import { create } from 'zustand'
import type { UpdateState } from '../../../shared/api'
import { notify } from './toast'

interface UpdatesStore {
  /** `null` dans un simple navigateur, ou avant la première réponse du processus principal. */
  state: UpdateState | null
  /** Version dont l'utilisateur a refermé le bandeau (« Plus tard »). */
  dismissed: string | null
  dismiss: (version: string) => void
}

export const useUpdates = create<UpdatesStore>()((set) => ({
  state: null,
  dismissed: null,
  dismiss: (version) => set({ dismissed: version }),
}))

export const checkForUpdates = () => window.motio?.checkForUpdates()
export const downloadUpdate = () => window.motio?.downloadUpdate()
export const installUpdate = () => window.motio?.installUpdate()
export const setAutoUpdate = (on: boolean) => window.motio?.setAutoUpdate(on)

/** Suit l'état des mises à jour ; après une recherche manuelle, annonce aussi le résultat. */
export function useUpdateState(): void {
  useEffect(() => {
    const motio = window.motio
    if (!motio) return
    motio.getUpdateState().then((state) => useUpdates.setState({ state }), () => {})
    return motio.onUpdateState((state) => {
      const prev = useUpdates.getState().state
      useUpdates.setState({ state })
      if (!state.manual || prev?.status.state !== 'checking') return
      if (state.status.state === 'up-to-date') notify(`Motio ${state.current} est à jour.`)
      else if (state.status.state === 'error') notify(state.status.message, 'error')
      else if (state.status.state === 'unsupported') notify(state.status.reason, 'error')
    })
  }, [])
}

/** Texte court de l'état des mises à jour (pied de l'écran Projets). */
export function updateLabel(state: UpdateState): string {
  const s = state.status
  switch (s.state) {
    case 'checking':
      return 'Recherche de mises à jour…'
    case 'up-to-date':
      return 'À jour'
    case 'available':
      return `Version ${s.version} disponible`
    case 'downloading':
      return `Téléchargement de la ${s.version}… ${Math.round(s.progress * 100)} %`
    case 'ready':
      return `Version ${s.version} prête à installer`
    case 'error':
      return 'Échec de la recherche'
    case 'unsupported':
      return 'Mises à jour indisponibles'
    default:
      return state.auto ? 'Mises à jour automatiques' : 'Mises à jour manuelles'
  }
}
