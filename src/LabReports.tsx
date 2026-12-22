import { useI18n } from './i18n/I18n'
import { useId, useState } from 'react'
import { readEvidenceFile, type LabMeasurement } from './evidenceFiles'
import { uid } from './store'
import type { LabReport } from './types'

type Draft = Omit<LabReport, 'id'>

const fields = [
  ['name', 'Göstərici'],
  ['value', 'Nəticə'],
  ['unit', 'Vahid'],
  ['ref', 'Referens intervalı'],
] as const

export default function LabReports({ reports, onChange }: {
  reports: LabReport[]
  onChange: (reports: LabReport[]) => void
}) {
  const { tx } = useI18n()
  const inputId = useId()
  const [selected, setSelected] = useState<File | null>(null)
  const [draft, setDraft] = useState<Draft | null>(null)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [removing, setRemoving] = useState<string | null>(null)

  const extract = async () => {
    if (!selected) return
    setError('')
    setMessage('')
    setBusy(true)
    try {
      if (selected.size > 3_000_000) throw new Error('PDF faylı 3 MB-dan böyükdür.')
      if (!(await selected.slice(0, 5).text()).startsWith('%PDF-')) throw new Error('Etibarlı PDF faylı seçin.')
      const result = await readEvidenceFile(selected, 'application/pdf')
      if (result.kind !== 'pdf' || !result.items.length) throw new Error('PDF-də göstərici oxunmadı.')
      setDraft({ date: result.date, source: result.source ?? '', items: result.items })
    } catch (err) {
      setError(err instanceof Error && err.message ? err.message : 'PDF emal edilmədi.')
    } finally {
      setBusy(false)
    }
  }

  const save = () => {
    if (!draft) return
    const items = draft.items.map((item) => ({
      name: item.name.trim(), value: item.value.trim(), unit: item.unit.trim(), ref: item.ref.trim(),
    }))
    if (!items.length || items.some(({ name, value }) => !name || !value || /^oxunmur[.!]?$/i.test(name) || /^oxunmur[.!]?$/i.test(value))) {
      setError('Hər sətirdə göstəricinin adını və nəticəsini yoxlayın. Oxunmayan sətirləri çıxara bilərsiniz.')
      return
    }
    onChange([{ id: uid(), date: draft.date.trim(), source: draft.source.trim(), items }, ...reports])
    setDraft(null)
    setSelected(null)
    setError('')
    setMessage('Təsdiqlənmiş nəticələr saxlanıldı.')
  }

  return (
    <div className="card">
      <h3>{tx('Laborator analizlər')}</h3>
      <p className="hint">{tx('Şəxsi məlumatlardan təmizlənmiş demo PDF seçin. Göstəriciləri çıxarmaq üçün fayl Gemini-yə göndərilir. Təsdiqlədiyiniz göstəricilər pasiyentin tarixçəsində saxlanılır.')}</p>
      {draft ? (
        <>
          <p className="hint">{tx('Göstəriciləri, vahidləri və referens intervallarını PDF ilə tutuşdurun. Sənəddə tarix və ya laboratoriya göstərilməyibsə, xananı boş saxlayın.')}</p>
          <label htmlFor={inputId + '-date'}>{tx('Sənəddəki tarix')}</label>
          <input id={inputId + '-date'} value={draft.date} onChange={(e) => setDraft({ ...draft, date: e.target.value })} />
          <label htmlFor={inputId + '-source'}>{tx('Laboratoriya və ya klinika')}</label>
          <input id={inputId + '-source'} value={draft.source} onChange={(e) => setDraft({ ...draft, source: e.target.value })} />
          {draft.items.map((item, i) => (
            <fieldset key={i} className="psyq">
              <legend>{tx('Göstərici {n}', { n: i + 1 })}</legend>
              <div className="grid">
                {fields.map(([key, label]) => (
                  <label key={key}>
                    {tx(label)}
                    <input value={item[key]} onChange={(e) => setDraft({
                      ...draft, items: draft.items.map((row, rowIndex) => rowIndex === i ? { ...row, [key]: e.target.value } : row),
                    })} />
                  </label>
                ))}
              </div>
              <button onClick={() => setDraft({ ...draft, items: draft.items.filter((_, rowIndex) => rowIndex !== i) })}>
                {tx('Sətri çıxar')}
              </button>
            </fieldset>
          ))}
          <div className="row">
            <button onClick={() => setDraft({ ...draft, items: [...draft.items, { name: '', value: '', unit: '', ref: '' }] })}>
              {tx('Göstərici əlavə et')}
            </button>
            <button className="primary big" onClick={save}>{tx('Təsdiqlə və saxla')}</button>
            <button className="big" onClick={() => { setDraft(null); setSelected(null); setError('') }}>{tx('Ləğv et')}</button>
          </div>
        </>
      ) : (
        <>
          <label htmlFor={inputId}>{tx('Analiz cavabı (PDF, ən çox 3 MB)')}</label>
          <input id={inputId} type="file" accept=".pdf,application/pdf" disabled={busy} onChange={(e) => {
            setSelected(e.target.files?.[0] ?? null)
            setError('')
            setMessage('')
          }} />
          <button className="big" disabled={!selected || busy} onClick={extract}>
            {tx(busy ? 'PDF oxunur…' : 'PDF-i göndər və oxu')}
          </button>
        </>
      )}
      {error && <p className="error" role="alert">{tx(error)}</p>}
      {message && <p role="status">{tx(message)}</p>}
      {reports.length === 0 && <p className="msub">{tx('Saxlanmış analiz yoxdur.')}</p>}
      {reports.map((report) => (
        <details key={report.id}>
          <summary>{report.date || tx('Tarix göstərilməyib')} · {report.source || tx('Yüklənmiş PDF')} · {tx('{n} göstərici', { n: report.items.length })}</summary>
          <Measurements items={report.items} />
          {removing === report.id ? (
            <div className="row">
              <button onClick={() => { onChange(reports.filter((r) => r.id !== report.id)); setRemoving(null) }}>
                {tx('Silməni təsdiqlə')}
              </button>
              <button onClick={() => setRemoving(null)}>{tx('Ləğv et')}</button>
            </div>
          ) : <button onClick={() => setRemoving(report.id)}>{tx('Analizi sil')}</button>}
        </details>
      ))}
    </div>
  )
}

function Measurements({ items }: { items: LabMeasurement[] }) {
  const { tx } = useI18n()
  return (
    <div className="tablewrap" tabIndex={0} role="region" aria-label={tx('Analiz nəticələri')}>
      <table>
        <thead><tr>{fields.map(([key, label]) => <th key={key} scope="col">{tx(label)}</th>)}</tr></thead>
        <tbody>{items.map((item, i) => <tr key={i}>{fields.map(([key]) => <td key={key}>{item[key] || '—'}</td>)}</tr>)}</tbody>
      </table>
    </div>
  )
}
