import { test } from 'node:test'
import assert from 'node:assert/strict'
import { findProblems, checkDir } from './check-synthetic.mjs'

test('repository fixtures pass', () => {
  assert.deepEqual(checkDir('fixtures/synthetic'), [])
})

test('rejects a real-format 7-character FIN', () => {
  const p = findProblems({ synthetic: true, patients: [{ fin: '5ABC12D' }] })
  assert.equal(p.length, 1)
  assert.match(p[0], /FIN must match/)
})

test('rejects missing synthetic marker', () => {
  assert.match(findProblems({ patients: [] })[0], /synthetic/)
})

test('rejects real-looking phone and e-mail', () => {
  const p = findProblems({ synthetic: true, u: [{ phone: '+994501234567', email: 'a@gmail.com' }] })
  assert.equal(p.length, 2)
})

test('flags FIN-shaped text in free fields', () => {
  const p = findProblems({ synthetic: true, note: 'see 7XK2M9Q' })
  assert.match(p[0], /looks like a real FIN/)
})
