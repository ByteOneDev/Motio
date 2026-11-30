// Interface seule dans un navigateur (sans Electron), pour itérer vite : http://localhost:5181
import { resolve } from 'node:path'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
  root: resolve(__dirname, 'src/renderer'),
  resolve: { alias: { '@': resolve(__dirname, '../src/renderer/src'), '@cutio': resolve(__dirname, 'src/renderer/src') } },
  plugins: [react(), tailwindcss()],
  server: { port: 5181, strictPort: true, fs: { allow: [resolve(__dirname, '..')] } },
})
