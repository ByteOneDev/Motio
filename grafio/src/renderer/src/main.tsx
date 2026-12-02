import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@/fonts'
import './index.css'
import { useEditor } from '@/store/editor'
import { App, useApp } from './App'
import { usePixel } from './pixel/pixelStore'
import { usePhoto } from './photo/photoStore'

// En développement, les stores sont accessibles depuis la console.
if (import.meta.env.DEV) Object.assign(window, { __grafio: useApp, __page: useEditor, __pixel: usePixel, __photo: usePhoto })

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
