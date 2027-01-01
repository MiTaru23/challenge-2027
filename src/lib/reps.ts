// Zählt Wiederholungen aus den 33 Körperpunkten von MediaPipe Pose. Reine Logik, ohne Kamera testbar.
import type { Kind } from './rules.ts'

export type P = { x: number; y: number; z: number; visibility?: number }
const ARMS = [[11, 13, 15], [12, 14, 16]] as const
const seen = (p?: P) => !!p && (p.visibility ?? 1) > 0.5

export function angle(a: P, b: P, c: P) {
  const u = [a.x - b.x, a.y - b.y, a.z - b.z], v = [c.x - b.x, c.y - b.y, c.z - b.z]
  const dot = u[0] * v[0] + u[1] * v[1] + u[2] * v[2]
  const cos = dot / (Math.hypot(...u) * Math.hypot(...v) || 1)
  return (Math.acos(Math.max(-1, Math.min(1, cos))) * 180) / Math.PI
}

// Werte an echten Videos eingestellt: Das Modell sieht gestreckte Arme oft nur als 130 bis 140 Grad.
const STRETCHED = 130, PUSH_LOW = 102, MIN_MS = { push: 450, pull: 900 }
const CHIN = 0.24, HANG = 0.42 // Abstand Nase unter Händen, in Torsolängen: oben bzw. im Hang
const GRACE_MS = 350 // kurze Aussetzer der Erkennung überbrücken

export type Frame = { count: number; hint: string; /** 0 = gestreckt, 1 = tief bzw. oben */ depth: number; tracked: boolean }

export class RepCounter {
  count = 0
  private smooth: number | null = null
  private armed = false // Startposition (Arme gestreckt) war da
  private deep = false // Umkehrpunkt war da
  private last = -Infinity
  private seenAt = 0
  private kind: Kind
  constructor(kind: Kind) { this.kind = kind }

  /** img: Bildkoordinaten (y nach unten), world: Meter, für Winkel aus jeder Kameraperspektive. */
  update(img: P[] | undefined, world: P[] | undefined, t: number): Frame {
    const arms = img && world ? ARMS.filter(a => a.every(i => seen(img[i]))) : []
    if (!img || !world || !arms.length) return this.lost('Arme und Schultern ins Bild', t)

    const mean = (f: (a: readonly number[]) => number) => arms.reduce((s, a) => s + f(a), 0) / arms.length
    const shoulder = mean(a => img[a[0]].y), wrist = mean(a => img[a[2]].y)
    const pull = this.kind === 'pull'
    if (!pull && (wrist < shoulder || upright(img, world))) return this.lost('In die Liegestützposition', t)
    const hips = (img[23].y + img[24].y) / 2, torso = Math.abs(hips - shoulder)
    const nose = pull && seen(img[0]) ? (img[0].y - wrist) / (torso || 1) : null
    // Oben am Umkehrpunkt dürfen die Schultern ruhig auf Handhöhe sein, hängen muss man trotzdem.
    if (pull && wrist > hips) return this.lost('An die Stange hängen', t)

    const raw = mean(a => angle(world[a[0]], world[a[1]], world[a[2]]))
    const mix = this.smooth === null ? 1 : 1 - Math.exp(-(t - this.seenAt) / 50)
    const s = (this.smooth = (this.smooth ?? raw) + (raw - (this.smooth ?? raw)) * mix)
    this.seenAt = t

    const there = pull ? (nose !== null ? nose < CHIN : s < 85) : s <= PUSH_LOW
    const start = s >= STRETCHED && (!pull || (nose ?? 1) > HANG)
    const part = pull && nose !== null ? (HANG - nose) / (HANG - CHIN) : (STRETCHED - s) / (STRETCHED - (pull ? 85 : PUSH_LOW))
    const depth = Math.max(0, Math.min(1, part))

    // Gezählt wird immer erst zurück in der Startposition. So zählt auch das Loslassen der Stange nicht.
    if (start) {
      if (this.armed && this.deep) this.hit(t)
      this.armed = true
      this.deep = false
    } else if (this.armed && there) this.deep = true

    const hint = !this.armed ? 'Arme ganz strecken'
      : this.deep ? (pull ? 'Ganz ablassen' : 'Hochdrücken')
      : depth > 0.35 ? (pull ? 'Höher' : 'Tiefer') : 'Los'
    return { count: this.count, hint, depth, tracked: true }
  }

  private hit(t: number) {
    if (t - this.last < MIN_MS[this.kind]) return
    this.last = t
    this.count++
  }
  private lost(hint: string, t: number): Frame {
    // Nach einem längeren Aussetzer muss die Startposition neu kommen, sonst zählt Aufstehen mit.
    if (t - this.seenAt > GRACE_MS) {
      this.smooth = null
      this.armed = this.deep = false
    }
    return { count: this.count, hint, depth: 0, tracked: false }
  }
}

/** Steht die Person? Nur entscheiden, wenn die Hüfte wirklich zu sehen ist. */
function upright(img: P[], world: P[]) {
  if (!seen(img[23]) || !seen(img[24])) return false
  const mid = (a: P, b: P) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, z: (a.z + b.z) / 2 })
  const s = mid(world[11], world[12]), h = mid(world[23], world[24])
  const len = Math.hypot(s.x - h.x, s.y - h.y, s.z - h.z)
  return len > 0.2 && (h.y - s.y) / len > 0.8
}
