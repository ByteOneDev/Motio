import { resolve } from 'node:path'
import { defineConfig } from 'electron-vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// Grafio réutilise le moteur de Motio (rendu, textes, formes, vectorisation) : alias « @ » vers ses sources.
export default defineConfig({
  main: {},
  preload: {},
  renderer: {
    // Chemins explicites : la commande est lancée depuis la racine du dépôt (npm run grafio:build).
    root: resolve(__dirname, 'src/renderer'),
    build: { outDir: resolve(__dirname, 'out/renderer'), rollupOptions: { input: resolve(__dirname, 'src/renderer/index.html') } },
    resolve: { alias: { '@': resolve(__dirname, '../src/renderer/src'), '@grafio': resolve(__dirname, 'src/renderer/src') } },
    plugins: [react(), tailwindcss()],
  },
})
