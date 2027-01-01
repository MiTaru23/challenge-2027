import test from 'node:test'
import assert from 'node:assert/strict'
import { RepCounter, type P } from '../src/lib/reps.ts'

// Baut eine Pose mit gewünschtem Ellbogenwinkel; hands = Hände unter oder über den Schultern.
function pose(deg: number, hands: 'below' | 'above', o: { nose?: number; vis?: number; standing?: boolean } = {}) {
  const pts: P[] = Array.from({ length: 33 }, () => ({ x: 0, y: 0.5, z: 0, visibility: 0 }))
  const dir = hands === 'below' ? 1 : -1, half = ((deg / 2) * Math.PI) / 180, v = o.vis ?? 1
  for (const [side, s, e, w] of [[-1, 11, 13, 15], [1, 12, 14, 16]]) {
    pts[s] = { x: side * 0.1, y: 0.5, z: 0, visibility: v }
    pts[e] = { x: side * (0.1 + 0.2 * Math.cos(half)), y: 0.5 + dir * 0.2 * Math.sin(half), z: 0, visibility: v }
    pts[w] = { x: side * 0.1, y: 0.5 + dir * 0.4 * Math.sin(half), z: 0, visibility: v }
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
