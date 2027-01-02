import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { RepCounter, type P } from '../src/lib/reps.ts'

// Baut eine Pose mit gewünschtem Ellbogenwinkel; hands = Hände unter oder über den Schultern.
// Beim Liegestütz (below) stehen die Hände fest auf y = 0.9 und der Körper sinkt. Mit wave bewegen sich nur die Hände.
function pose(deg: number, hands: 'below' | 'above', o: { nose?: number; vis?: number; standing?: boolean; wave?: boolean } = {}) {
  const pts: P[] = Array.from({ length: 33 }, () => ({ x: 0, y: 0.5, z: 0, visibility: 0 }))
  const dir = hands === 'below' ? 1 : -1, half = ((deg / 2) * Math.PI) / 180, v = o.vis ?? 1
  const y = hands === 'below' && !o.wave && !o.standing ? 0.9 - 0.4 * Math.sin(half) : 0.5
  for (const [side, s, e, w] of [[-1, 11, 13, 15], [1, 12, 14, 16]]) {
    pts[s] = { x: side * 0.1, y, z: 0, visibility: v }
    pts[e] = { x: side * (0.1 + 0.2 * Math.cos(half)), y: y + dir * 0.2 * Math.sin(half), z: 0, visibility: v }
    pts[w] = { x: side * 0.1, y: y + dir * 0.4 * Math.sin(half), z: 0, visibility: v }
  }
  if (o.nose !== undefined) pts[0] = { x: 0, y: o.nose, z: 0, visibility: 1 }
  if (hands === 'above') for (const i of [23, 24]) pts[i] = { x: 0, y: 0.9, z: 0, visibility: 1 }
  if (o.standing) for (const i of [23, 24]) pts[i] = { x: 0, y: 1, z: 0, visibility: 1 }
  return pts
}
function run(c: RepCounter, degs: number[], hands: 'below' | 'above', o = {}) {
  let t = (run as any).t ?? 0
  for (const d of degs) for (let i = 0; i < 12; i++) { const p = pose(d, hands, o); c.update(p, p, (t += 50)) }
  ;(run as any).t = t
  return c.count
}
test('Liegestütze zählen beim Hochdrücken', () => {
  const c = new RepCounter('push')
  assert.equal(run(c, [170, 80], 'below'), 0)
  assert.equal(run(c, [170, 80, 170], 'below'), 2)
})
test('Halbe Liegestütze zählen nicht', () => {
  assert.equal(run(new RepCounter('push'), [170, 120, 170, 125, 170], 'below'), 0)
})
test('Im Stehen zählt kein Liegestütz', () => {
  assert.equal(run(new RepCounter('push'), [170, 80, 170], 'below', { standing: true }), 0)
})
test('Klimmzüge zählen nach dem Ablassen, nur aus dem Hang', () => {
  const c = new RepCounter('pull')
  assert.equal(run(c, [60, 170], 'above'), 0)
  assert.equal(run(c, [60, 110, 60], 'above'), 0)
  assert.equal(run(c, [170, 60, 170], 'above'), 2)
})
test('Aussetzer der Erkennung ergeben keine Wiederholung', () => {
  const c = new RepCounter('push')
  run(c, [170, 80], 'below')
  c.update(undefined, undefined, 1e6)
  assert.equal(run(c, [170], 'below'), 0)
})
test('Kinn über der Stange zählt, kurzes Loslassen nicht', () => {
  const chin = new RepCounter('pull')
  run(chin, [170], 'above')
  run(chin, [105], 'above', { nose: 0.1 })
  assert.equal(run(chin, [170], 'above', { nose: 0.4 }), 1)
  const drop = new RepCounter('pull')
  let t = 0
  for (const [deg, nose, n] of [[170, 0.4, 10], [115, 0.1, 2]]) for (let i = 0; i < n; i++) { const p = pose(deg, 'above', { nose }); drop.update(p, p, (t += 66)) }
  drop.update(undefined, undefined, t + 66)
  assert.equal(drop.count, 0)
})
test('Arme beugen ohne dass der Körper sinkt, ist kein Liegestütz', () => {
  assert.equal(run(new RepCounter('push'), [170, 80, 170, 60, 170], 'below', { wave: true }), 0)
})
test('Unten ablegen und erst nach langer Pause hochkommen zählt nicht', () => {
  const c = new RepCounter('push')
  run(c, [170], 'below')
  run(c, Array(20).fill(80), 'below')
  assert.equal(run(c, [170], 'below'), 0)
  assert.equal(run(c, [80, 170], 'below'), 1)
})
test('Kurzer Aussetzer unten bricht die Wiederholung nicht ab', () => {
  const c = new RepCounter('push')
  let t = 0
  const step = (deg: number | null, n: number) => { for (let i = 0; i < n; i++) { t += 66; const p = deg === null ? undefined : pose(deg, 'below'); c.update(p, p, t) } }
  step(170, 8); step(80, 5); step(null, 8); step(170, 5)
  assert.equal(c.count, 1)
})
test('Hinweise sagen, wohin mit dem Handy', () => {
  const c = new RepCounter('push')
  assert.match(c.update(undefined, undefined, 0).hint, /1 m vor dich/)
  const cut = pose(170, 'below', { vis: 0.2 }); cut[15].y = cut[16].y = 1.2
  assert.match(c.update(cut, cut, 50).hint, /weiter weg/)
  // Dreimal nur halb runter: sagen, warum nichts zählt.
  const half = new RepCounter('push')
  assert.equal(run(half, [170, 110, 170, 110, 170, 110, 170], 'below'), 0)
  const p = pose(170, 'below')
  assert.match(half.update(p, p, (run as any).t + 50).hint, /tiefer gehen/)
})

// Echte Körperpunkte (lite-Modell, 15 Bilder/s) aus Aufnahmen von vorne, Anzahl an den Bildern nachgezählt.
// Je Bild: Zeit in ms, dann für 9 Punkte Bild x, y, Sichtbarkeit und Welt x, y, z in Hundertsteln.
const POINTS = [0, 11, 12, 13, 14, 15, 16, 23, 24]
const clips: { name: string; reps: number; frames: number[][] }[] = JSON.parse(readFileSync(new URL('./fixtures/front.json', import.meta.url), 'utf8'))
function replay(frames: number[][], squash = 1) {
  const c = new RepCounter('push'), base = frames[0]
  for (const f of frames) {
    if (f.length === 1) { c.update(undefined, undefined, f[0]); continue }
    const empty = () => Array.from({ length: 33 }, (): P => ({ x: 0, y: 0, z: 0, visibility: 0 })), img = empty(), world = empty()
    const at = (i: number) => (base[i] + squash * (f[i] - base[i])) / 100
    POINTS.forEach((k, n) => {
      const o = 1 + n * 6
      img[k] = { x: at(o), y: at(o + 1), z: 0, visibility: f[o + 2] / 100 }
      world[k] = { x: at(o + 3), y: at(o + 4), z: at(o + 5), visibility: f[o + 2] / 100 }
    })
    c.update(img, world, f[0])
  }
  return c.count
}
for (const { name, reps, frames } of clips) test(`Von vorne: ${name} ergibt ${reps}`, () => assert.equal(replay(frames), reps))
test('Von vorne: dieselben Aufnahmen auf 40 % Tiefe gestaucht zählen nicht', () => {
  for (const { frames } of clips) assert.equal(replay(frames, 0.4), 0)
})

test('Bei 7,5 Bildern/s zählen die Frontaufnahmen in beiden Abtastphasen', () => {
  for (const { name, reps, frames } of clips) {
    for (const phase of [0, 1]) {
      const sparse = frames.filter((_, i) => i % 2 === phase)
      assert.equal(replay(sparse), reps, name)
      assert.equal(replay(sparse, 0.5), 0, name)
    }
  }
})

test('Anderer Bildausschnitt bei gestreckten Armen setzt die Startposition neu', () => {
  const c = new RepCounter('push')
  const start = pose(170, 'below')
  c.update(start, start, 0)
  let t = 0
  for (const deg of [170, 170, 80, 80, 80, 170, 170, 170]) {
    const world = pose(deg, 'below')
    const img = world.map(p => ({ ...p, y: 0.9 + (p.y - 0.9) * 0.6 }))
    c.update(img, world, t += 66)
    if (deg === 80) assert.equal(c.count, 0)
  }
  assert.equal(c.count, 1)
})

test('Beim Zählen springt der Hinweis nicht kurz auf „Tiefer“', () => {
  const c = new RepCounter('push')
  const top = pose(170, 'below'), low = pose(80, 'below')
  c.update(top, top, 0)
  c.update(low, low, 300)
  const shifted = top.map(p => ({ ...p, y: 0.9 + (p.y - 0.9) * 0.7 }))
  const f = c.update(shifted, top, 600)
  assert.equal(f.count, 1)
  assert.equal(f.depth, 0)
  assert.equal(f.hint, 'Los')
})
test('Kniebeugen und Hampelmänner zählen nicht, wenn die Beine senkrecht unter dem Körper sind', () => {
  const c = new RepCounter('push')
  for (let t = 0; t < 8000; t += 50) {
    const p = pose(125 + 45 * Math.cos((t / 1000) * Math.PI), 'below')
    for (const [i, x, y] of [[23, -0.05, 0.75], [24, 0.05, 0.75], [25, -0.05, 0.95], [26, 0.05, 0.95]]) p[i] = { x, y, z: 0, visibility: 1 }
    c.update(p, p, t)
  }
  assert.equal(c.count, 0)
})

// Von hinten an der Türstange: Die Hände bleiben am oberen Bildrand,
// während die Nase im Hang zu hoch geschätzt wird.
function barPose(shoulder: number, nose: number, wrist = 0.05, torso = 0.32) {
  const img = pose(170, 'above', { nose })
  for (const i of [11, 12]) img[i].y = shoulder
  for (const i of [15, 16]) img[i].y = wrist
  for (const i of [23, 24]) img[i].y = shoulder + torso
  return img
}

test('Klimmzug am Bildrand überbrückt ein auf die Beine gesprungenes Skelett', () => {
  const c = new RepCounter('pull')
  const straight = pose(170, 'above'), bent = pose(80, 'above')
  const hang = barPose(0.27, 0.14)
  assert.equal(c.update(hang, straight, 0).depth, 0)
  assert.equal(c.update(barPose(0.11, 0.01), bent, 400).hint, 'Ganz ablassen')
  for (const t of [500, 900, 1400, 1800]) {
    const bad = c.update(barPose(0.6, 0.54, 0.58, 0.14), straight, t)
    assert.equal(bad.tracked, false)
    assert.equal(bad.hint, 'Ganz ablassen')
    assert.equal(bad.count, 0)
  }
  assert.equal(c.update(hang, straight, 2000).count, 1)
  assert.equal(c.update(hang, straight, 2100).count, 1)
})

test('Klimmzug braucht eine echte Aufwärtsbewegung am Bildrand', () => {
  const c = new RepCounter('pull'), straight = pose(170, 'above')
  const hang = barPose(0.27, 0.14)
  c.update(hang, straight, 0)
  c.update(barPose(0.26, 0.03), pose(80, 'above'), 300)
  assert.equal(c.update(hang, straight, 600).count, 0)
  assert.equal(c.update(barPose(0.62, 0.48, 0.41), straight, 700).tracked, false)
  assert.equal(c.update(hang, straight, 900).count, 0)
})

test('Loslassen oder zu langer Ausfall bricht den Klimmzug auch nach dem Umkehrpunkt ab', () => {
  for (const release of [false, true]) {
    const c = new RepCounter('pull'), straight = pose(170, 'above')
    const hang = barPose(0.27, 0.21)
    c.update(hang, straight, 0)
    assert.equal(c.update(barPose(0.11, 0.03), pose(75, 'above'), 300).hint, 'Ganz ablassen')
    if (release) c.update(barPose(0.3, 0.21, 0.6), straight, 600)
    assert.equal(c.update(hang, straight, release ? 1100 : 2500).count, 0)
  }
})

test('Ein Bildausfall allein ersetzt den oberen Umkehrpunkt nicht', () => {
  const c = new RepCounter('pull'), straight = pose(170, 'above')
  const hang = barPose(0.27, 0.14)
  c.update(hang, straight, 0)
  c.update(undefined, undefined, 300)
  c.update(barPose(0.11, 0.01), pose(80, 'above'), 900)
  assert.equal(c.update(hang, straight, 1200).count, 0)
})
