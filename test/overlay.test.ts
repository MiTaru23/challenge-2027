import test from 'node:test'
import assert from 'node:assert/strict'
import { SkeletonOverlay } from '../src/lib/overlay.ts'

const pose = (y: number, visibility = 1) => Array.from({ length: 33 }, () => ({ x: 0.5, y, z: 0, visibility }))

test('Skelett dämpft Zittern ohne Messpunkte zu ändern und folgt schnellen Bewegungen', () => {
  const overlay = new SkeletonOverlay()
  overlay.update(pose(0.5), 0)
  const raw = pose(0.51)
  const y = overlay.update(raw, 33)![11].y
  assert.ok(y > 0.5 && y < 0.505)
  assert.equal(raw[11].y, 0.51)
  assert.equal(overlay.update(pose(0.7), 66)![11].y, 0.7)
})

test('Nach verdeckten Gelenken und Bildaussetzern startet die Zeichnung am aktuellen Punkt', () => {
  const overlay = new SkeletonOverlay()
  overlay.update(pose(0.5, 0.1), 0)
  assert.equal(overlay.update(pose(0.51), 33)![15].y, 0.51)
  assert.equal(overlay.update(undefined, 66), undefined)
  assert.equal(overlay.update(pose(0.52), 99)![15].y, 0.52)
  assert.equal(overlay.update(pose(0.53), 400)![15].y, 0.53)
})
