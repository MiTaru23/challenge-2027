// Kopiert die MediaPipe-Laufzeit aus node_modules, damit sie von der eigenen Seite kommt.
import { cpSync, mkdirSync, readdirSync } from 'node:fs'
const from = 'node_modules/@mediapipe/tasks-vision/wasm', to = 'public/mp/wasm'
mkdirSync(to, { recursive: true })
for (const f of readdirSync(from).filter(f => f.startsWith('vision_'))) cpSync(`${from}/${f}`, `${to}/${f}`)
