import type { P } from './reps.ts'

export const JOINTS = [11, 12, 13, 14, 15, 16, 23, 24]

/** Nur für die Zeichnung. Kleine Schwankungen dämpfen, schnellen Bewegungen direkt folgen. */
export class SkeletonOverlay {
  private last = -Infinity
  private points?: P[]

  update(raw: P[] | undefined, now: number) {
    const dt = now - this.last
    this.last = now
    const prev = this.points
    if (!raw || !prev || dt > 200) return (this.points = raw)

    const points = raw.slice(), base = 1 - Math.exp(-dt / 90)
    for (const i of JOINTS) {
      const a = prev[i], b = raw[i]
      if ((a.visibility ?? 1) <= 0.5 || (b.visibility ?? 1) <= 0.5) continue
      const dx = b.x - a.x, dy = b.y - a.y
      // Ab 4 % Bildbreite bzw. -höhe bleibt keine Verzögerung.
      const k = Math.min(1, Math.max(base, Math.hypot(dx, dy) / 0.04))
      points[i] = { ...b, x: a.x + dx * k, y: a.y + dy * k }
    }
    return (this.points = points)
  }
}
