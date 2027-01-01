import test from 'node:test'
import assert from 'node:assert/strict'
import { berlinDate, dateToDay, dayToDate, goal, status } from '../src/lib/rules.ts'

test('Regel', () => {
  assert.deepEqual([1, 2, 3, 100, 365].map(n => Object.values(goal(n))), [[1, 0], [1, 1], [2, 1], [50, 50], [183, 182]])
})
test('Datum', () => {
  assert.equal(dayToDate(1), '2027-01-01'); assert.equal(dayToDate(365), '2027-12-31')
  assert.equal(dateToDay('2027-04-10'), 100)
  assert.equal(berlinDate(new Date('2027-01-01T23:30:00Z')), '2027-01-02')
  assert.equal(berlinDate(new Date('2027-07-01T22:30:00Z')), '2027-07-02')
})
test('Status', () => {
  const full = (...ns: number[]) => new Map(ns.map(n => [n, goal(n)]))
  assert.equal(status(full(), 1, false).out, null)
  assert.equal(status(full(1, 2), 3, false).level, 2)
  assert.equal(status(full(1, 2, 3), 3, false).level, 3)
  const o = status(full(1, 3, 4), 4, false)
  assert.equal(o.out, 2); assert.equal(o.level, 1); assert.equal(o.doneToday, true)
  const b = status(full(1, 3), 4, true)
  assert.equal(b.out, null); assert.deepEqual(b.missing, [2])
  // Mehr Liegestütze ersetzen keine Klimmzüge
  assert.equal(status(new Map([[1, goal(1)], [2, { push: 9, pull: 0 }]]), 3, false).out, 2)
  assert.equal(status(full(...Array.from({ length: 365 }, (_, i) => i + 1)), 366, false).level, 365)
})
