import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// Relative base: läuft unter jedem Pfad, auch GitHub Pages /<repo>/
export default defineConfig({ base: './', plugins: [react()] })
