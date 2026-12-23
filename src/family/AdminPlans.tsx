import { useState } from 'react'
import { num } from '../num'
import type { PlanConfig } from '../types'
import { validatePlan, type PlanProblem } from './family'

const TITLE = { monthly: 'Aylıq ailə abunəsi', yearly: 'İllik ailə abunəsi' }
const PROBLEM: Record<PlanProblem, string> = { price: 'Qiymət 0–10000 ₼ arasında olsun və ya boş qalsın', members: 'Üzv sayı 1–20 arasında olsun' }

/**
 * #5 B129 — admin page for plans and entitlements (demo, this browser only).
 * The real check is on the server: /api/v1/admin/plans requires ROLE_ADMIN.
 * B128: an empty price stays "not set"; the system never fills one in.
 * Entitlements are product features; no plan carries clinical record access (B127).
 */
export function AdminPlans({ config, onSave, today }: { config: PlanConfig[]; onSave: (c: PlanConfig[]) => void; today: string }) {
  const [rows, setRows] = useState(() => config.map((c) => ({ ...c, price: c.price === null ? '' : String(c.price), maxMembers: String(c.maxMembers) }))) // text while typing: "9." is not a number yet
  const [err, setErr] = useState<Record<string, PlanProblem[]>>({})
  const [saved, setSaved] = useState(false)
  const set = (i: number, patch: Partial<(typeof rows)[number]>) => { setSaved(false); setRows(rows.map((r, j) => (j === i ? { ...r, ...patch } : r))) }
  const save = () => {
    const next: PlanConfig[] = rows.map((r) => ({ ...r, price: r.price.trim() === '' ? null : num(r.price), maxMembers: num(r.maxMembers) }))
    const e = Object.fromEntries(next.map((r) => [r.plan, validatePlan(r)]).filter(([, p]) => p.length))
    setErr(e)
    if (Object.keys(e).length) return
    onSave(next.map((r, i) => (JSON.stringify(r) === JSON.stringify(config[i]) ? r : { ...r, updatedAt: today })))
    setSaved(true)
  }
  return (
    <section className="adminplans">
      <h2>Admin: abunə planları</h2>
      <p className="hint">Demo admin paneli. Real sistemdə bu dəyişikliklər yalnız ADMIN rolu ilə serverdə saxlanılır. Ödəniş sandbox rejimindədir.</p>
      <div className="tablewrap" tabIndex={0} role="region" aria-label="Plan cədvəli">
        <table>
          <thead><tr><th>Plan</th><th>Qiymət (₼)</th><th>Maks. üzv</th><th>Aktiv</th><th>Yenilənib</th></tr></thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={r.plan}>
                <th scope="row">{TITLE[r.plan]}</th>
                <td><input aria-label={`${TITLE[r.plan]} qiyməti`} inputMode="decimal" value={r.price} placeholder="təyin edilməyib"
                  onChange={(e) => set(i, { price: e.target.value })} /></td>
                <td><input aria-label={`${TITLE[r.plan]} maksimum üzv`} inputMode="numeric" value={r.maxMembers}
                  onChange={(e) => set(i, { maxMembers: e.target.value })} /></td>
                <td><input type="checkbox" aria-label={`${TITLE[r.plan]} aktivdir`} checked={r.active} onChange={(e) => set(i, { active: e.target.checked })} /></td>
                <td>{r.updatedAt}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {Object.entries(err).map(([plan, p]) => (
        <div key={plan} role="alert"><ul className="errors">{p.map((x) => <li key={x}>{TITLE[plan as keyof typeof TITLE]}: {PROBLEM[x]}</li>)}</ul></div>
      ))}
      <button className="primary big" onClick={save}>Yadda saxla</button>
      {saved && <p role="status">Saxlanıldı.</p>}
      <p className="hint">İmkanlar: izləmə, xəbərdarlıqlar, ortaq təqvim və sənədlər. Heç bir plan başqasının tibbi qeydlərinə giriş vermir — bunu yalnız pasiyentin öz razılığı verir.</p>
    </section>
  )
}
