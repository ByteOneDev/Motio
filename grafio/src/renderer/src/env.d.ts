/// <reference types="vite/client" />
import type { GrafioApi } from '../../shared/api'

declare global {
  interface Window {
    /** Absent quand l'interface tourne dans un simple navigateur (npm run grafio:web). */
    grafio?: GrafioApi
  }
}

export {}
