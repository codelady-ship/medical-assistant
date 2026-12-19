// B240: SQL values must be bound parameters. Rejects a value glued into a quoted SQL literal: = '" + x
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import test from 'node:test'

const root = new URL('../backend/src/main/java/', import.meta.url)
const GLUED = /(=|<>|<|>|\(|,|\blike|\bin)\s*'%?"\s*\+/i

test('the pattern catches glued SQL values', () => {
  assert.match(`"h.id = '" + id + "'"`, GLUED)
  assert.match(`"x in ('" + id + "')"`, GLUED)
  assert.doesNotMatch(`"h.id = ?", id`, GLUED)
})

test('no backend query glues a value into a quoted SQL literal', () => {
  const files = readdirSync(root, { recursive: true }).filter((f) => String(f).endsWith('.java'))
  assert.ok(files.length > 20)
  const hits = files.flatMap((f) => readFileSync(new URL(String(f).replaceAll('\\', '/'), root), 'utf8').split('\n')
    .flatMap((line, i) => (GLUED.test(line) ? [`${f}:${i + 1} ${line.trim()}`] : [])))
  assert.deepEqual(hits, [])
})
