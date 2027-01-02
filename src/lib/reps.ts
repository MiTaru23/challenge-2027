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
// Von vorne bleibt der geschätzte Ellbogen unten oft bei 105 bis 120 Grad hängen. Verlässlich ist dort, wie weit die
// Schultern zu den Händen sinken: aktuelle Armhöhe geteilt durch die eigene Armhöhe in der Startposition.
const SUNK = 0.62, SUNK_ELBOW = 128, FLOOR = 0.4, FLOOR_ELBOW = 150, RAISED = 0.75, MOVED_MS = 500
const MIN_REACH = 0.22 // Meter: darunter zeigen gestreckte Arme nicht nach unten, sondern die Kamera schaut von oben
const CHIN = 0.24, HANG = 0.42 // Abstand Nase unter Händen, in Torsolängen: oben bzw. im Hang
const GRACE_MS = 350 // kurze Aussetzer der Erkennung überbrücken
const GRACE_LOW_MS = 900 // unten im Liegestütz länger, weil Gesicht und Brust dort oft die Arme verdecken
const GRACE_HANG_MS = 500 // Bei 5 Bildern pro Sekunde darf ein einzelnes Bild fehlen.
const GRACE_PULL_MS = 2000 // Nur nach erkanntem oberen Umkehrpunkt, bis der Kopf wieder im Bild ist.
const BAR_HINT = 'Handy höher ausrichten, Stange und Kopf ins Bild'
const CLOSE = 'Handy weiter weg, Kopf und Hände ins Bild'
const MIN_DOWN_MS = 200, MAX_REP_MS = 10000 // kürzer ist ein Messfehler, länger ist Ablegen oder Unterarmstütz

export type Frame = { count: number; hint: string; /** 0 = gestreckt, 1 = tief bzw. oben */ depth: number; tracked: boolean }
type Arm = readonly number[]
/** Startposition des Liegestützes: Armhöhe in Metern, Höhe von Schultern und Händen im Bild, Zeitpunkt. */
type Top = { reach: number; shoulder: number; wrist: number; hands: Partial<Record<number, P>>; t: number }

const mean = (arms: Arm[], f: (a: Arm) => number) => arms.reduce((s, a) => s + f(a), 0) / arms.length
const clamp = (x: number) => Math.max(0, Math.min(1, x))

export class RepCounter {
  count = 0
  private smooth: number | null = null
  private reach = 0
  private top: Top | null = null
  private bar: { wrist: number; torso: number; shoulder: number; edge: boolean } | null = null
  private armed = false // Startposition (Arme gestreckt) war da
  private deep = false // Umkehrpunkt war da
  private away: number | null = null // seit wann die Arme gestreckt sind, aber nicht an der alten Stelle
  private shallow = 0 // Senkungen in Folge, die nicht gezählt haben
  private low = 1 // kleinste Armhöhe seit der Startposition
  private last = -Infinity
  private seenAt = 0
  private kind: Kind
  constructor(kind: Kind) { this.kind = kind }

  /** img: Bildkoordinaten (y nach unten), world: Meter, für Winkel aus jeder Kameraperspektive. */
  update(img: P[] | undefined, world: P[] | undefined, t: number): Frame {
    if (this.bar && t - this.seenAt > (this.deep ? GRACE_PULL_MS : GRACE_HANG_MS)) this.resetPull()
    const arms = img && world ? ARMS.filter(a => a.every(i => seen(img[i]))) : []
    if (!img || !world || !arms.length) return this.lost(this.kind === 'push' ? placement(img) : BAR_HINT, t)
    return this.kind === 'push' ? this.push(img, world, arms, t) : this.pull(img, world, arms, t)
  }

  private push(img: P[], world: P[], arms: Arm[], t: number): Frame {
    const shoulder = mean(arms, a => img[a[0]].y), wrist = mean(arms, a => img[a[2]].y)
    if (wrist < shoulder || standing(img)) return this.lost('In die Liegestützposition', t)
    const gap = t - this.seenAt
    const first = this.smooth === null, k = this.mix(t), s = this.elbow(world, arms, k, t)
    const height = mean(arms, a => world[a[2]].y - world[a[0]].y)
    this.reach = first ? height : this.reach + (height - this.reach) * k

    const top = this.top, size = top ? top.wrist - top.shoulder : 1
    const drop = top ? (shoulder - top.shoulder) / size : 0, lift = top ? (top.wrist - wrist) / size : 0
    // Anteil der Armhöhe aus der Startposition, im Raum und im Bild gemessen: 1 = oben, 0 = Schultern auf Handhöhe.
    const rel = top ? (this.reach / top.reach + 1 - drop - lift) / 2 : 1
    // Beim Liegestütz sinkt der Körper und die Hände bleiben stehen. Beim Winken oder Hinknien ist es umgekehrt.
    const body = drop > 0.2 && drop > lift * 0.55
    // Bei höchstens 10 Bildern/s fehlt manchmal das Bild mit gebeugten Ellbogen. Ein
    // verdecktes Handgelenk kann dabei springen. Die andere Hand muss am Boden bleiben.
    const deepDrop = top && gap >= 100 && gap <= GRACE_MS && drop > 0.4 && rel <= FLOOR && arms.some(([, , i]) => {
      const hand = top.hands[i]
      return hand && Math.hypot(img[i].x - hand.x, img[i].y - hand.y) < size * 0.12
    })
    const there = body && (s <= PUSH_LOW || (rel <= SUNK && s <= SUNK_ELBOW)
      || (rel <= FLOOR && s <= FLOOR_ELBOW) || deepDrop)

    if (this.armed && t - top!.t > MAX_REP_MS) this.armed = this.deep = false
    const back = this.armed && rel >= RAISED && Math.abs(drop) < 0.35 && Math.abs(lift) < 0.35
    const long = s >= STRETCHED || (back && rel >= 0.88 && s >= 115)
    // Nach einem Perspektivwechsel kann die Schulter tiefer im Bild stehen.
    // Bei voller Armhöhe und gestreckten Armen schon vor dem Absenken neu einmessen.
    const realign = this.armed && !this.deep && drop >= 0.35 && Math.abs(lift) < 0.15
      && rel >= RAISED && this.reach >= top!.reach
    if (!long) this.away = null
    else if (!back && !there) this.away ??= t
    // Wer länger mit gestreckten Armen woanders ist, hat sich umgesetzt oder steht auf: neu anfangen. Gezählt wird dann
    // nur, wenn die Schultern wieder oben sind (Hände umgesetzt, Klatsch-Liegestütz).
    const moved = long && !back && !there && this.reach >= MIN_REACH && (!this.armed || realign || t - this.away! > MOVED_MS)
    const atTop = moved || (long && back)
    if (atTop) {
      this.away = null
      if (this.deep && Math.abs(drop) < 0.35 && t - top!.t > MIN_DOWN_MS) this.hit(t)
      this.shallow = this.deep || moved ? 0 : this.shallow + (this.low < RAISED + 0.1 ? 1 : 0)
      this.low = 1
      // Gemerkt wird der höchste Punkt dieser Startposition. Er verfällt langsam, falls er ein Ausreißer war.
      if (back && !this.deep) top!.reach *= 0.95 ** ((t - top!.t) / 1000)
      if (!back || this.deep || this.reach >= top!.reach) {
        const hands: Top['hands'] = {}
        for (const [, , i] of arms) hands[i] = img[i]
        this.top = { reach: this.reach, shoulder, wrist, hands, t }
      } else top!.t = t
      this.armed = true
      this.deep = false
    } else if (this.armed) {
      if (there) this.deep = true
      if (drop > 0.1) this.low = Math.min(this.low, rel)
    }

    const depth = clamp(body && !atTop ? Math.max((STRETCHED - s) / (STRETCHED - PUSH_LOW), (1 - rel) / (1 - SUNK)) : 0)
    const hint = this.deep ? 'Hochdrücken' : depth > 0.35 ? 'Tiefer'
      : shoulder < 0.02 || wrist > 1 ? CLOSE
      : upright(img, world) ? 'In die Liegestützposition'
      : this.shallow > 2 ? 'Zählt nicht: tiefer gehen oder Handy weiter weg'
      : this.armed ? 'Los'
      : s >= STRETCHED ? 'Handy tiefer stellen, flach vor dich' : 'Arme ganz strecken'
    return { count: this.count, hint, depth, tracked: true }
  }

  private pull(img: P[], world: P[], arms: Arm[], t: number): Frame {
    const shoulder = mean(arms, a => img[a[0]].y), wrist = mean(arms, a => img[a[2]].y)
    const torso = (img[23].y + img[24].y) / 2 - shoulder
    // Wenn der Kopf oben verschwindet, setzt das Modell gelegentlich ein zweites,
    // kleineres Skelett auf die Beine. Solche Bilder auch aus der Glättung heraushalten.
    const bar = this.bar
    if (torso <= 0 || (bar && (torso < bar.torso * 0.7 || torso > bar.torso * 1.6))) return this.lost(BAR_HINT, t)
    // Nur klar gesenkte Hände bei plausibler Körperhaltung als Loslassen werten.
    const headAbove = seen(img[0]) && shoulder - img[0].y > torso * 0.2
    if (bar && wrist > shoulder + torso * 0.75 && (headAbove || wrist > shoulder + torso)) {
      this.resetPull()
      return this.lost('An die Stange hängen', t)
    }
    if (bar && Math.abs(wrist - bar.wrist) > bar.torso * 0.55) return this.lost(BAR_HINT, t)
    if (wrist > shoulder + (bar ? torso * 0.15 : 0)) return this.lost('An die Stange hängen', t)
    const nose = seen(img[0]) ? (img[0].y - wrist) / torso : null
    const s = this.elbow(world, arms, this.mix(t), t)

    // Am oberen Bildrand schätzt das Modell von hinten die Nase oft schon im Hang
    // auf Griffhöhe. Dann müssen die Schultern steigen und die Ellbogen gebeugt sein.
    const edge = wrist < 0.1 && nose !== null && nose <= HANG
    const rise = bar ? (bar.shoulder - shoulder) / bar.torso : 0
    const reach = (shoulder - wrist) / torso
    // Schwankt die Schätzung der Hände am Bildrand, bleibt der Griff aus dem Hang maßgeblich.
    const hang = bar?.edge ? rise < 0.2 && (shoulder - bar.wrist) / torso > 0.6
      : (nose ?? 1) > HANG || (edge && reach > 0.6)
    const start = s >= STRETCHED && reach > 0.4 && hang
    const there = bar?.edge ? rise > 0.35 && s < 115 && (nose === null || nose < CHIN)
      : nose !== null ? nose < CHIN : s < 85

    // Erst die Rückkehr in den Hang zählt.
    if (start) {
      if (bar && this.deep) this.hit(t)
      if (!bar?.edge || (edge && shoulder > bar.shoulder && reach > 0.6)) this.bar = { wrist, torso, shoulder, edge }
      this.deep = false
    } else if (bar && there) this.deep = true

    const depth = !bar || start ? 0 : clamp(bar.edge ? rise / 0.45
      : nose !== null ? (HANG - nose) / (HANG - CHIN) : (STRETCHED - s) / (STRETCHED - 85))
    const hint = this.deep ? 'Ganz ablassen' : wrist < 0 ? BAR_HINT
      : !this.bar ? 'Arme ganz strecken' : depth > 0.35 ? 'Höher' : 'Los'
    return { count: this.count, hint, depth, tracked: true }
  }

  private resetPull() {
    this.bar = this.smooth = null
    this.deep = false
  }

  /** Anteil des neuen Messwerts beim Glätten, abhängig von der Zeit seit dem letzten Bild. */
  private mix(t: number) { return this.smooth === null ? 1 : 1 - Math.exp(-(t - this.seenAt) / 50) }
  private elbow(world: P[], arms: Arm[], k: number, t: number) {
    const raw = mean(arms, a => angle(world[a[0]], world[a[1]], world[a[2]]))
    this.seenAt = t
    return (this.smooth = this.smooth === null ? raw : this.smooth + (raw - this.smooth) * k)
  }
  private hit(t: number) {
    if (t - this.last < MIN_MS[this.kind]) return
    this.last = t
    this.count++
  }
  private lost(hint: string, t: number): Frame {
    if (this.bar) {
      return { count: this.count, hint: this.deep ? 'Ganz ablassen' : hint, depth: this.deep ? 1 : 0, tracked: false }
    }
    // Nach einem längeren Aussetzer muss die Startposition neu kommen, sonst zählt Aufstehen mit.
    if (t - this.seenAt > (this.deep && this.kind === 'push' ? GRACE_LOW_MS : GRACE_MS)) {
      this.smooth = this.top = this.away = null
      this.armed = this.deep = false
    }
    return { count: this.count, hint, depth: 0, tracked: false }
  }
}

/** Was fehlt im Bild, und wohin mit dem Handy? */
function placement(img: P[] | undefined) {
  if (!img) return 'Handy gut 1 m vor dich stellen, Kopf und Hände im Bild'
  const cut = [11, 12, 15, 16].some(i => img[i].x < 0 || img[i].x > 1 || img[i].y < 0 || img[i].y > 1)
  return cut ? CLOSE : 'Arme und Schultern ins Bild'
}

/** Sicher im Stehen: Hüfte und Knie klar zu sehen und senkrecht unter den Schultern. Sonst zählen Hampelmänner und Kniebeugen. */
function standing(img: P[]) {
  if (![11, 12, 23, 24, 25, 26].every(i => (img[i].visibility ?? 1) > 0.7)) return false
  const mid = (i: number) => ({ x: (img[i].x + img[i + 1].x) / 2, y: (img[i].y + img[i + 1].y) / 2 })
  const s = mid(11), h = mid(23), k = mid(25), down = h.y - s.y, torso = Math.hypot(h.x - s.x, down)
  return down > 0.9 * torso && down > 0.9 * Math.hypot(img[11].x - img[12].x, img[11].y - img[12].y) && k.y - h.y > 0.1 * torso
}

/** Steht oder kniet die Person? Von vorne oft nur geraten, deshalb allein für den Hinweis, nie fürs Zählen. */
function upright(img: P[], world: P[]) {
  if (!seen(img[23]) || !seen(img[24])) return false
  const d = (k: 'x' | 'y' | 'z') => (world[23][k] + world[24][k] - world[11][k] - world[12][k]) / 2
  return d('y') > 0.8 * Math.hypot(d('x'), d('y'), d('z'))
}
