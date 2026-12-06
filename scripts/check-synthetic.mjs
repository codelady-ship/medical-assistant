#!/usr/bin/env node
// Guard: fixtures must be obviously synthetic (ADR-0003, AGENTS.md "No real FIN or health data").
import { readdirSync, readFileSync } from 'node:fs'
import { join, extname } from 'node:path'
import { fileURLToPath } from 'node:url'

const SYN_ID = /^SYN\d{5}$/
const DEMO_PHONE = /^\+994000000\d{3}$/
const DEMO_MAIL = /@example\.org$/

/** Returns a list of human-readable problems for one parsed fixture. */
export function findProblems(doc, file = 'fixture') {
  const problems = []
  if (doc?.synthetic !== true) problems.push(`${file}: top-level "synthetic": true is required`)
  const walk = (value, path) => {
    if (Array.isArray(value)) return value.forEach((v, i) => walk(v, `${path}[${i}]`))
    if (value && typeof value === 'object') {
      for (const [k, v] of Object.entries(value)) {
        const p = `${path}.${k}`
        const key = k.toLowerCase()
        if (key === 'fin' && (typeof v !== 'string' || !SYN_ID.test(v))) problems.push(`${file}${p}: FIN must match SYN#####`)
        else if (key === 'phone' && (typeof v !== 'string' || !DEMO_PHONE.test(v))) problems.push(`${file}${p}: phone must be +994000000xxx`)
        else if (key === 'email' && (typeof v !== 'string' || !DEMO_MAIL.test(v))) problems.push(`${file}${p}: e-mail must be @example.org`)
        else walk(v, p)
      }
      return
    }
    // Any free-text value shaped like a real 7-char FIN is suspicious.
    if (typeof value === 'string' && /\b[0-9A-HJ-NP-Z]{7}\b/.test(value) && /\d/.test(value) && /[A-Z]/.test(value)) {
      problems.push(`${file}${path}: value looks like a real FIN`)
    }
  }
  walk(doc, '')
  return problems
}

export function checkDir(dir) {
  const problems = []
  for (const name of readdirSync(dir)) {
    if (extname(name) !== '.json') continue
    let doc
    try { doc = JSON.parse(readFileSync(join(dir, name), 'utf8')) } catch (e) { problems.push(`${name}: invalid JSON (${e.message})`); continue }
    problems.push(...findProblems(doc, name))
  }
  return problems
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const dir = process.argv[2] ?? 'fixtures/synthetic'
  const problems = checkDir(dir)
  if (problems.length) { console.error(problems.join('\n')); process.exit(1) }
  console.log(`synthetic fixtures OK (${dir})`)
}
