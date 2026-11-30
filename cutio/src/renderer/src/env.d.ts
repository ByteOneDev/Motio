/// <reference types="vite/client" />
import type { CutioApi } from '../../shared/api'

declare global {
  interface Window {
    /** Absent quand l'interface tourne dans un simple navigateur (npm run cutio:web). */
    cutio?: CutioApi
  }
}

export {}
