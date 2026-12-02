import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@/fonts'
import './index.css'
import { App } from './App'
import { useEditor } from '@/store/editor'
import { useCutio } from './store'

// En développement, le store est accessible depuis la console : __cutio.getState()
if (import.meta.env.DEV) Object.assign(window, { __cutio: useCutio, __player: useEditor })

// Un fichier lâché hors d'une zone prévue ne doit pas remplacer l'application.
for (const type of ['dragover', 'drop']) {
  window.addEventListener(type, (e) => {
    if ((e as DragEvent).dataTransfer?.types.includes('Files')) e.preventDefault()
  })
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
