import type { Member } from '../types'

/**
 * #21 aggregate-only research view (mirrors backend ResearchService.suppress).
 * Cells smaller than k are hidden; when exactly one cell is hidden, the smallest visible one is hidden
 * too, and the total is withheld, so a hidden cell cannot be recovered by subtraction.
 * All dimensions count the same people, so one of them can give the total that another one withholds.
 * While any dimension has a small cell, only the first such dimension is shown and the others are withheld.
 * k comes from configuration. With no k (or k < 2) nothing is released.
 */
export interface Cell { group: string; count: number | null; suppressed: boolean }
export type Aggregate = { released: false } | { released: true; k: number; cells: Cell[]; total: number | null; withheld?: boolean }
export type Dimension = 'sex' | 'age' | 'condition'

export function suppress(raw: { group: string; count: number }[], k: number): { cells: Cell[]; total: number | null } {
  const cells: Cell[] = raw.map((c) => (c.count < k ? { group: c.group, count: null, suppressed: true } : { ...c, suppressed: false }))
  const hidden = cells.filter((c) => c.suppressed).length
  if (hidden === 1) {
    const visible = cells.filter((c) => !c.suppressed)
    if (visible.length) {
      const min = visible.reduce((a, b) => ((b.count ?? 0) < (a.count ?? 0) ? b : a))
      cells[cells.indexOf(min)] = { group: min.group, count: null, suppressed: true }
    }
  }
  let total: number | null = hidden === 0 ? raw.reduce((s, c) => s + c.count, 0) : null
  if (total !== null && total < k) total = null
  return { cells, total }
}

const group = (m: Member, d: Dimension, year: number): string => {
  if (d === 'sex') return m.sex || '?'
  if (d === 'age') return m.birthYear ? `${Math.floor((year - m.birthYear) / 10) * 10}+` : '?'
  return m.condition
}

/** Only members who opted in are counted; the output never carries a name, FIN or id. */
export function aggregate(members: Member[], optedIn: string[], d: Dimension, k: number | null, year: number): Aggregate {
  if (!k || k < 2) return { released: false }
  const count = (dim: Dimension) => {
    const counts = new Map<string, number>()
    for (const m of members) if (optedIn.includes(m.id)) counts.set(group(m, dim, year), (counts.get(group(m, dim, year)) ?? 0) + 1)
    return [...counts.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([g, n]) => ({ group: g, count: n }))
  }
  const small = (['sex', 'age', 'condition'] as const).find((x) => count(x).some((c) => c.count < k))
  if (small && small !== d) return { released: true, k, cells: [], total: null, withheld: true }
  return { released: true, k, ...suppress(count(d), k) }
}
