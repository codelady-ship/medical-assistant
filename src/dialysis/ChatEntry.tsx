// Enter a session by writing a short message (B137). Values are read by simple rules (not AI),
// shown as a preview, and saved only after the user confirms — or moved into the form to correct.
import { useState } from 'react'
import { useI18n } from '../i18n/I18n'
import { readChat, type Draft } from './entry'

const L = {
  az: {
    title: 'Mesajla yaz', label: 'Dializ nəticəsini sözlə yazın',
    placeholder: 'Məs.: çəki əvvəl 64,2 sonra 62; təzyiq əvvəl 145/88 sonra 128/79; nəbz 76; maye 2,1 litr',
    read: 'Oxu', preview: 'Yoxlayın — düzgündürsə təsdiq edin', nothing: 'Heç bir dəyər tanınmadı. Formdan istifadə edin.',
    notAi: 'Avtomatik oxuma (AI deyil). Təsdiq etməyənə qədər heç nə saxlanmır.', confirm: 'Təsdiq et və saxla', edit: 'Formda düzəlt',
    missing: 'Çatışmayan', bad: 'Özünü pis hiss edir',
    f: { weightBefore: 'Çəki əvvəl (kq)', weightAfter: 'Çəki sonra (kq)', sysBefore: 'Təzyiq əvvəl — yuxarı', diaBefore: 'Təzyiq əvvəl — aşağı', sysAfter: 'Təzyiq sonra — yuxarı', diaAfter: 'Təzyiq sonra — aşağı', pulse: 'Nəbz', ufLiters: 'Ölçülmüş maye (L)' },
  },
  en: {
    title: 'Write it as a message', label: 'Describe the dialysis result in words',
    placeholder: 'E.g.: weight before 64.2 after 62; bp 145/88 after 128/79; pulse 76; fluid 2.1 l',
    read: 'Read', preview: 'Check — confirm if correct', nothing: 'No values recognised. Please use the form.',
    notAi: 'Automatic reading (not AI). Nothing is saved until you confirm.', confirm: 'Confirm and save', edit: 'Correct in the form',
    missing: 'Missing', bad: 'Feels unwell',
    f: { weightBefore: 'Weight before (kg)', weightAfter: 'Weight after (kg)', sysBefore: 'BP before — systolic', diaBefore: 'BP before — diastolic', sysAfter: 'BP after — systolic', diaAfter: 'BP after — diastolic', pulse: 'Pulse', ufLiters: 'Measured fluid (L)' },
  },
}

/** `text`/`onTextChange` (optional) let the parent keep the message in the autosaved draft (#65). */
export function ChatEntry({ onConfirm, onEdit, problems, text: outerText, onTextChange }: {
  /** Returns true when the session was saved; on failure the text and preview stay so nothing is lost. */
  onConfirm: (d: Draft) => boolean; onEdit: (d: Draft) => void; problems?: string
  text?: string; onTextChange?: (s: string) => void
}) {
  const { lang } = useI18n()
  const t = L[lang]
  const [innerText, setInnerText] = useState('')
  const text = outerText ?? innerText
  const setText = (s: string) => { setInnerText(s); onTextChange?.(s) }
  const [draft, setDraft] = useState<Draft | null>(null)
  const keys = Object.keys(t.f) as (keyof typeof t.f)[]
  const missing = draft ? keys.filter((k) => k !== 'ufLiters' && draft[k] === undefined) : []

  return (
    <div className="card chatentry">
      <h3>{t.title}</h3>
      <label htmlFor="chatmsg">{t.label}</label>
      <textarea id="chatmsg" rows={3} value={text} placeholder={t.placeholder} onChange={(e) => { setText(e.target.value); setDraft(null) }} />
      <button type="button" className="big" onClick={() => setDraft(readChat(text))} disabled={!text.trim()}>{t.read}</button>
      <p className="hint">{t.notAi}</p>
      {draft && (Object.keys(draft).length === 0 ? <p className="error" role="alert">{t.nothing}</p> : (
        <div className="preview" aria-live="polite">
          <h4>{t.preview}</h4>
          <dl className="previewlist">
            {keys.filter((k) => draft[k] !== undefined).map((k) => (<div key={k}><dt>{t.f[k]}</dt><dd>{draft[k]}</dd></div>))}
            {draft.feelsBad && <div><dt>{t.bad}</dt><dd>✓</dd></div>}
          </dl>
          {missing.length > 0 && <p className="error" role="alert">{t.missing}: {missing.map((k) => t.f[k]).join(', ')}</p>}
          {problems && <p className="error" role="alert">{problems}</p>}
          <div className="row">
            <button type="button" className="primary big" disabled={missing.length > 0} onClick={() => { if (onConfirm(draft)) { setText(''); setDraft(null) } }}>{t.confirm}</button>
            <button type="button" className="big" onClick={() => { onEdit(draft); setDraft(null) }}>{t.edit}</button>
          </div>
        </div>
      ))}
    </div>
  )
}
