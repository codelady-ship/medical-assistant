import { useEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { parseLinkCode } from './linkCode'
import { AzOnly, useI18n } from './i18n/I18n'
import { typed } from './i18n/inner'
import { focusHeading, focusOnce } from './focusHeading'
import type { DialysisReading, MedEvent, Member, Notice, PsychCheck, Subscription } from './types'
import { ChatEntry } from './dialysis/ChatEntry'
import { DialysisTrends } from './dialysis/DialysisTrends'
import { num, validate, type Draft, type Problem } from './dialysis/entry'
import { latest, nextField, prefillInto, previousSession, type FormKey } from './dialysis/quick'
import { clearAllDrafts, clearDraft, loadDraft, restoredDate, saveDraft } from './dialysis/draft'
import { isReviewed, weightChange } from './dialysis/trends'
import { checkReading, latestAlerts, worst, type Limits } from './rules'
import { activeSub, addPlan, canSee, DAMAGED_NOTICE, deleteDamaged, isLocalData, isValidFin, KEY, load, normFin, readCopy, save as store, today, uid, type DB } from './store'
import { DoctorSummary, Plans, PsychForm } from './Extra'
import Support from './Support'
import DataNote from './DataNote'
import { DamagedDelete } from './DamagedDelete'
import Advisor from './Advisor'
import Hero from './Hero'
import { useReveal } from './reveal'
import Research from './Research'
import { AlertList, Contacts, NoticeBanner } from './Alarm'
import { History, RxCheck } from './Rx'
import LabReports from './LabReports'
import { FamilyPsych, PsychSessions, PsychologistView } from './Psychologist'
import { InstallButton } from './Install'
import { PinLogin, type Restored, type Role } from './PinLogin'
import { LinkDevice } from './LinkDevice'
import { adoptedCopy, autoBackup, backupExists, deleteBackup, deriveKeys, isBackupOff, isNewerCopy, keysFromRaw, markEdited, openBackup, replaceCopy, uploadBackup, type CloudKeys } from './cloud'
import { MyAppointments, ProDesk, ProDirectory } from './Pros'
import { FamilyHub } from './family/FamilyHub'
import { AdminPlans } from './family/AdminPlans'
import { familyNotices, planPrice, visibleMembers } from './family/family'
import { DoctorAlerts, ThresholdEditor } from './alerts/ThresholdEditor'
import { activeLimits } from './alerts/limits'
import { ackByDoctor, careGap, doctorConnected, seenStatus } from './alerts/doctorSeen'
import { CareGapCard, SeenBadge } from './alerts/SeenStatus'
import { smsStatus } from './alerts/channels'
import { ClinicalNotes, MyPatients } from './doctor/DoctorDesk'
import { addToMyPatients } from './doctor/doctor'
import { isSuspended } from './directory/directory'
import { AdminSpecialists } from './directory/AdminSpecialists'
import { afterOwnEdit, bookable } from './directory/directory'
import { ResearchConsent, ResearchPanel } from './research/ResearchPanel'
import { ChronicCard, PsychPatientCard, PsychWorkspace } from './psychology/PsychCards'
import { RxPanel } from './rx/RxPanel'
import { CoreLogin } from './core/CoreLogin'
import { CareFinder } from './care/CareFinder'
import { validBirthYear } from './memberData'
import { cancelReading, hasConsent, liveReadings, markNotices, localNow, mayConsent, type NurseData } from './nurse/nurse'
import { hasGrant } from './psychology/psych'
import { checkPin } from './pin'
import { PainCard } from './pain/PainCard'
import type { PainReport } from './pain/pain'
import { GivenList, NurseCard, NurseDesk } from './nurse/NurseDesk'
import { PharmacyDesk, RxQr, SupplyCard } from './pharmacy/PharmacyCards'

/** The linked computer's sign-in; an unreadable value counts as absent */
function readLinked(): { fin: string; raw: string; role: Role } | null {
  try {
    const l = JSON.parse(localStorage.getItem('medasist.linked') ?? 'null')
    if (l && typeof l.fin === 'string' && typeof l.raw === 'string' && typeof l.role === 'string') return l
  } catch { /* unreadable */ }
  localStorage.removeItem('medasist.linked')
  return null
}

type Screen = { name: 'home' } | { name: 'member'; id: string } | { name: 'addMember' } | { name: 'support' } | { name: 'care' } | { name: 'plans' } | { name: 'advisor' } | { name: 'research'; problem?: string; context?: string } | { name: 'psych' } | { name: 'family' } | { name: 'link' } | { name: 'pros'; kind?: 'həkim' | 'psixoloq' } | { name: 'hub' } | { name: 'dataNote' }

const SIZES = [20, 24, 30]
/** Browser tab title of each screen. Never a person's name, nor the psychology screens: titles are seen on shared devices and stay in the browser history. */
const SCREEN_TITLE = {
  home: null, member: 'title.member', addMember: 'title.addMember', support: 'nav.training', care: 'nav.care', plans: 'title.plans', advisor: 'nav.ai',
  research: 'nav.research', psych: null, family: null, link: 'nav.web', pros: 'nav.findPro', hub: 'title.hub', dataNote: 'dataNote.link',
} as const
const LEVEL_TEXT = { ok: 'Normal', warn: 'Diqqət', danger: 'Həkimə müraciət edin' }

export default function App() {
  const { t, tx, lang, setLang } = useI18n()
  useReveal()
  const [db, setDb] = useState(load)
  const [damaged, setDamaged] = useState(() => !!localStorage.getItem(DAMAGED_NOTICE))
  const [notSaved, setNotSaved] = useState(false) // browser storage is full
  /** Every change is marked, so only a changed browser sends its data to the server. Runs inside state updaters too, so the message is set afterwards. */
  const save = (next: DB) => {
    let ok = true
    try { store(next); markEdited() } catch { ok = false }
    queueMicrotask(() => setNotSaved(!ok))
    return ok
  }
  const [size, setSize] = useState(() => Number(localStorage.getItem('medasist.size')) || SIZES[1])
  const [contrast, setContrast] = useState(() => localStorage.getItem('medasist.contrast') === '1')
  const [user, setUser] = useState<{ fin: string; role: Role } | null>(null)
  const [aa, setAa] = useState(false)
  const [keys, setKeys] = useState<CloudKeys | null>(null)
  const [cloudAt, setCloudAt] = useState<string>('')
  const [backupOff, setBackupOff] = useState(false) // #80: istifadəçi serverdəki nüsxəni silib
  const [pinChanged, setPinChanged] = useState(false) // server bu PIN-i qəbul etmir: təkrar cəhd sahibi bloklayardı
  const [opened, setOpened] = useState(false) // the server copy was looked at after sign-in; nothing is sent before that
  const [newer, setNewer] = useState<'' | 'ask' | 'busy' | 'failed'>('') // another device saved newer data: saving stops until the person decides
  const [keepAt, setKeepAt] = useState<string | null>(null) // the server copy that the data of this device would replace: waits for "yes"
  const [linkCode] = useState(() => parseLinkCode(location.search))
  const linked = !!localStorage.getItem('medasist.linked')

  const replaceData = (data: unknown) => { const d = readCopy(data); if (!d || !save(d)) return false; setDb(d); return true }
  /** Giriş: açar yaddaşda saxlanılır (diskdə yox); serverdən bərpa varsa yerli məlumat onunla əvəz olunur */
  const login = (fin: string, role: Role, k: CloudKeys, restored?: Restored) => {
    const taken = !!restored && replaceData(restored.data)
    if (taken) adoptedCopy(fin, restored.savedAt)
    setOpened(taken); setNewer(''); setKeepAt(null); setBackupOff(false); setPinChanged(false); setCloudAt(taken ? restored.savedAt : ''); setKeys(k); setUser({ fin, role })
    setScreen(linkCode && !restored ? { name: 'link' } : { name: 'home' })
  }
  const logout = () => { setUser(null); setKeys(null); setOpened(false); setNewer(''); setKeepAt(null); setCloudAt(''); setBackupOff(false); setPinChanged(false); localStorage.removeItem('medasist.linked'); clearAllDrafts(storage()); setScreen({ name: 'home' }) }

  // Bağlı kompüter (Web versiya): açılışda avtomatik daxil ol
  useEffect(() => {
    const l = readLinked()
    if (!l) return
    Promise.resolve().then(() => keysFromRaw(l.fin, l.raw)).then((k) => { setKeys(k); setUser({ fin: l.fin, role: l.role }) }, () => localStorage.removeItem('medasist.linked'))
  }, [])

  // #80: silmə cavabı gələndə başqa istifadəçi daxil olubsa, onun vəziyyətinə toxunmasın
  const liveKeys = useRef<CloudKeys | null>(null)
  useEffect(() => { liveKeys.current = keys }, [keys])

  // Another tab of this browser saved: take its data, or the next save here would bring the old state back. Nothing is written, so tabs cannot loop;
  // the person stays signed in, and text being typed is kept by the forms themselves.
  useEffect(() => {
    const changed = (e: StorageEvent) => { if (e.key === KEY && e.newValue) setDb(load(e.newValue)) }
    window.addEventListener('storage', changed)
    return () => window.removeEventListener('storage', changed)
  }, [])

  const backupError = (e: unknown) => {
    if (isBackupOff(e)) return setBackupOff(true)
    if (isNewerCopy(e)) return setNewer('ask')
    setCloudAt('xəta')
    if ((e as { status?: number }).status === 403) setPinChanged(true)
  }
  const takeCopy = (k: CloudKeys) => (data: unknown) => liveKeys.current === k && replaceData(data)

  // After sign-in the server copy is looked at first: a device that was closed for days must not send its old data
  useEffect(() => {
    if (!keys || opened) return
    let stale = false
    openBackup(keys, takeCopy(keys), false, isLocalData).then((r) => { if (stale) return; if (r.state === 'newer') setNewer('ask'); else if ('savedAt' in r) setCloudAt(r.unsent ? '' : r.savedAt) })
      .catch((e) => { if (!stale) backupError(e) }).finally(() => { if (!stale) setOpened(true) })
    return () => { stale = true }
  }, [keys, opened])

  // A save that failed without internet starts again when the connection is back. Never after a refusal (403, 409, 410).
  useEffect(() => {
    if (cloudAt !== 'xəta' || newer || backupOff || pinChanged) return
    const again = () => setOpened(false)
    window.addEventListener('online', again)
    return () => window.removeEventListener('online', again)
  }, [cloudAt, newer, backupOff, pinChanged])

  const loadNewer = async () => {
    if (!keys) return
    setNewer('busy')
    try {
      const r = await openBackup(keys, takeCopy(keys), true)
      if (liveKeys.current !== keys) return
      setNewer(r.state === 'newer' ? 'ask' : ''); if ('savedAt' in r) setCloudAt(r.savedAt)
    } catch (e) {
      if (liveKeys.current !== keys) return
      if ((e as { status?: number }).status === 403) { setNewer(''); backupError(e) } else setNewer('failed')
    }
  }

  // "Keep the data of this device": first which copy it would replace, then, after a yes, exactly that copy. If another device saves
  // in between, the server refuses and the question comes back.
  const askKeep = async () => {
    if (!keys) return
    setNewer('busy')
    try {
      const { savedAt } = await backupExists(keys.fin)
      if (liveKeys.current !== keys) return
      if (savedAt) { setKeepAt(savedAt); setNewer('ask') } else setNewer('') // the copy is gone: saving goes on as usual
    } catch { if (liveKeys.current === keys) setNewer('failed') }
  }
  const keepLocal = () => { if (keys && keepAt) replaceCopy(keys.fin, keepAt); setKeepAt(null); setCloudAt(''); setNewer('') }

  // Avtomatik şifrəli ehtiyat nüsxə: hər dəyişiklikdən 2 san sonra serverə (dəyişiklik yoxdursa, heç nə göndərilmir)
  useEffect(() => {
    if (!keys || !opened || newer || backupOff || pinChanged) return
    let stale = false // çıxış və ya silmədən sonra gələn cavab vəziyyəti dəyişməsin
    const t = setTimeout(() => autoBackup(keys, load).then((at) => { if (!stale) setCloudAt(at) }, (e) => { if (!stale) backupError(e) }), 2000)
    return () => { stale = true; clearTimeout(t) }
  }, [db, keys, opened, newer, backupOff, pinChanged])
  const [screen, setScreen] = useState<Screen>({ name: 'home' })
  // #64: the data note returns to the screen and link it was opened from (keyboard / elderly users keep their place)
  const [noteReturn, setNoteReturn] = useState<{ screen: Screen; focus: string } | null>(null)
  const openNote = (focus: string) => { if (screen.name === 'dataNote') return; setNoteReturn({ screen, focus }); setScreen({ name: 'dataNote' }) }
  useEffect(() => {
    if (screen.name === 'dataNote' || !noteReturn) return
    if (screen === noteReturn.screen) { // left by the menu instead: the new screen starts at its top (below)
      const el = document.getElementById(noteReturn.focus)
      el?.scrollIntoView({ block: 'center' }); el?.focus()
    }
    setNoteReturn(null)
  }, [screen, noteReturn])

  // #40: a new screen starts at its top, with the focus on its heading, so a screen reader reads it and Tab continues from there
  const mainRef = useRef<HTMLElement>(null)
  const place = `${user?.fin ?? ''}/${screen.name}/${'id' in screen ? screen.id : ''}`
  const lastPlace = useRef(place)
  useEffect(() => {
    if (lastPlace.current === place) return
    lastPlace.current = place
    if (screen.name === 'dataNote' || screen === noteReturn?.screen) return // the data note places the focus itself, and gives it back
    window.scrollTo({ top: 0 })
    focusHeading(mainRef.current)
  }, [place, noteReturn, screen])
  useEffect(() => {
    const key = SCREEN_TITLE[screen.name]
    document.title = key ? `${t(key)} — ${t('brand')}` : t('brand')
  }, [screen.name, t])

  useEffect(() => {
    document.documentElement.style.fontSize = size + 'px'
    localStorage.setItem('medasist.size', String(size))
  }, [size])
  useEffect(() => {
    document.documentElement.classList.toggle('contrast', contrast)
    localStorage.setItem('medasist.contrast', contrast ? '1' : '0')
  }, [contrast])

  /** A part of the start page. From another signed-out screen the start page opens first, otherwise the part does not exist yet. */
  const goTo = (id: string) => {
    if (!document.getElementById(id)) flushSync(() => setScreen({ name: 'home' }))
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth' })
  }

  const update = (next: typeof db) => { setDb(next); save(next) }
  /** Applied to the current state, never to a copy taken before a wait (the signature check takes about a second). */
  const changeNurse = (f: (d: NurseData) => NurseData) => setDb((cur) => { const next = { ...cur, nurse: f(cur.nurse) }; save(next); return next })
  const changePain = (f: (l: PainReport[]) => PainReport[]) => setDb((cur) => { const next = { ...cur, pain: f(cur.pain) }; save(next); return next })
  const research = (problem: string) => setScreen({ name: 'research', problem })

  /** Ölçmə yazılır; qırmızı siqnal varsa hesab sahibinə və yaxınlara avtomatik bildiriş */
  const blocked = user?.role === 'doctor' && isSuspended(db.pros, user.fin)

  const addReading = (r: DialysisReading) => {
    const m = db.members.find((x) => x.id === r.memberId)
    const prev = previousSession(liveReadings(db.readings), r)
    const { L, source } = activeLimits(db.limitSets, r.memberId)
    const danger = checkReading(r, prev, L, source).filter((a) => a.level === 'danger')
    let notices = db.notices
    if (m && danger.length) {
      const toFins = [...new Set([m.ownerFin, m.fin, ...(m.contacts ?? []).map((c) => c.fin)])]
      const n: Notice = { id: uid(), memberId: m.id, readingId: r.id, date: r.date, level: 'danger', text: danger.map((a) => a.text).join('; '),
        toFins, phones: (m.contacts ?? []).map((c) => c.phone), sms: smsStatus(m), readBy: user ? [user.fin] : [] }
      notices = [...notices, n]
    }
    update({ ...db, readings: [...db.readings, r], notices })
    return danger.length ? (m?.contacts ?? []) : null
  }

  const cloudText = backupOff ? '☁️ –' : newer || cloudAt === 'xəta' ? '☁️ ✕' : cloudAt
    ? `☁️ ✓ ${new Date(cloudAt).toLocaleTimeString(lang === 'en' ? 'en-GB' : 'az-AZ', { hour: '2-digit', minute: '2-digit' })}` : '☁️ …'
  const cloudLabel = t(backupOff ? 'nav.cloudOff' : pinChanged ? 'nav.cloudPin' : newer ? 'nav.cloudNewer' : cloudAt === 'xəta' ? 'nav.cloudError' : 'nav.cloud')

  return (
    <div className="app">
      <a className="skiplink" href="#main" onClick={(e) => { e.preventDefault(); focusOnce(mainRef.current) }}>{t('nav.skip')}</a>
      <header className="topbar">
        <button className="brand" onClick={() => { setScreen({ name: 'home' }); window.scrollTo({ top: 0, behavior: 'smooth' }) }} aria-label={t('brand.home')}>{t('brand')}</button>
        <nav className="navlinks" aria-label={t('nav.menu')}>
          {!user && <><a href="#kime" onClick={(e) => { e.preventDefault(); goTo('kime') }}>{t('nav.who')}</a><a href="#nece" onClick={(e) => { e.preventDefault(); goTo('nece') }}>{t('nav.how')}</a></>}
          <button onClick={() => setScreen({ name: 'care' })}>{t('nav.care')}</button>
          <button onClick={() => setScreen({ name: 'support' })}>{t('nav.training')}</button>
          {user?.role === 'family' && <button onClick={() => setScreen({ name: 'psych' })}>{t('nav.psych')}</button>}
          {user?.role === 'family' && <button onClick={() => setScreen({ name: 'advisor' })}>{t('nav.ai')}</button>}
          {user?.role === 'family' && <button onClick={() => setScreen({ name: 'pros' })}>{t('nav.findPro')}</button>}
          {user && <button onClick={() => setScreen({ name: 'research' })}>{t('nav.research')}</button>}
          {user && !linked && <button onClick={() => setScreen({ name: 'link' })}>{t('nav.web')}</button>}
        </nav>
        <div className="navright">
          {/* #80: opens the data note, where the server copy can be deleted. The visible text is part of the accessible name. */}
          {user && <button id="dn-link-cloud" className="cloud" aria-label={`${cloudText} ${cloudLabel}`} title={cloudLabel} onClick={() => openNote('dn-link-cloud')}>{cloudText}</button>}
          {/* Visible text is the target language's own name (lang attribute set), so screen readers pronounce it correctly. */}
          <button className="langbtn" lang={lang === 'az' ? 'en' : 'az'} aria-label={t('lang.switch')} title={t('lang.switch')} onClick={() => setLang(lang === 'az' ? 'en' : 'az')}>{t('lang.code')}</button>
          <div className="aa" onKeyDown={(e) => { if (e.key === 'Escape' && aa) { setAa(false); e.currentTarget.querySelector('button')?.focus() } }}>
            <button onClick={() => setAa(!aa)} aria-expanded={aa} aria-label={t('view.button')}>Aa</button>
            {aa && (
              <div className="aapop" role="dialog" aria-label={t('view.dialog')}>
                <p>{t('view.textSize')}</p>
                <div className="row">{SIZES.map((s, i) => (
                  <button key={s} className={'size' + (s === size ? ' active' : '')} style={{ fontSize: 14 + i * 5 }} onClick={() => setSize(s)} aria-pressed={s === size} aria-label={t('view.sizeN', { n: i + 1 })}>A</button>
                ))}</div>
                <button className="wide" onClick={() => setContrast(!contrast)}>{contrast ? t('view.contrastOff') : t('view.contrastOn')}</button>
              </div>
            )}
          </div>
          {user ? <button onClick={logout}>{t('nav.logout')}</button>
            : <button className="cta" onClick={() => goTo('login')}>{t('nav.login')}</button>}
        </div>
      </header>

      <InstallButton />
      <main id="main" ref={mainRef}>
        {damaged && (
          <section className="alertbox warn" role="alert">
            <p>{t('save.damaged')}</p>
            <div className="row">
              <button className="big" onClick={() => { localStorage.removeItem(DAMAGED_NOTICE); setDamaged(false) }}>{t('save.understood')}</button>
              <DamagedDelete onDone={() => setDamaged(false)} />
            </div>
          </section>
        )}
        {/* fixed: it must be seen wherever on the page the change was made */}
        {notSaved && <p className="alertbox danger" role="alert" style={{ position: 'fixed', insetInline: 8, bottom: 8, margin: 0, zIndex: 60 }}>{t('save.full')}</p>}
        {user && newer && (
          <section className="alertbox warn" role="alert" aria-labelledby="newer-h">
            <h2 id="newer-h">{t('sync.title')}</h2>
            <p id="newer-p">{keepAt ? t('sync.keepAsk', { date: new Date(keepAt).toLocaleString(lang === 'en' ? 'en-GB' : 'az-AZ') }) : t('sync.text')}</p>
            {newer === 'failed' && <p className="error">{t('backup.error')}</p>}
            {keepAt ? (
              <div className="row" role="group" aria-labelledby="newer-p">
                <button className="big" autoFocus onClick={() => setKeepAt(null)}>{t('backup.cancel')}</button>
                <button className="primary big" onClick={keepLocal}>{t('sync.keepYes')}</button>
              </div>
            ) : (
              <div className="row">
                <button className="primary big" disabled={newer === 'busy'} onClick={loadNewer}>{t(newer === 'busy' ? 'backup.busy' : 'sync.load')}</button>
                <button className="big" disabled={newer === 'busy'} onClick={askKeep}>{t('sync.keep')}</button>
              </div>
            )}
          </section>
        )}
        {user && keys && screen.name === 'link' && (
          <AzOnly><LinkDevice keys={keys} role={user.role} db={db} initialCode={linkCode} onBack={() => setScreen({ name: 'home' })} /></AzOnly>
        )}
        {screen.name === 'support' && <Support onBack={() => setScreen({ name: 'home' })} />}
        {screen.name === 'dataNote' && <DataNote onBack={() => setScreen(noteReturn?.screen ?? { name: 'home' })}
          keys={user && !pinChanged ? keys : null} backup={user && keys ? {
            off: backupOff,
            onDelete: async () => { await deleteBackup(keys); deleteDamaged(); setDamaged(false); if (liveKeys.current === keys) { setBackupOff(true); setNewer(''); setKeepAt(null); setCloudAt('') } },
            onResume: async () => { const r = await uploadBackup(keys, db, true).catch((e) => { if (isNewerCopy(e) && liveKeys.current === keys) { setBackupOff(false); setNewer('ask') } throw e }); if (liveKeys.current === keys) { setBackupOff(false); setCloudAt(r.savedAt) } },
          } : undefined} />}

        {screen.name === 'care' && <CareFinder pros={db.pros} stock={db.pharmacy.stock ?? []} onBack={() => setScreen({ name: 'home' })} />}
        {!user && screen.name !== 'support' && screen.name !== 'dataNote' && screen.name !== 'care' && (
          <div className="landing">
            <Hero onStart={() => document.getElementById('login')?.scrollIntoView({ behavior: 'smooth' })}
              onHow={() => document.getElementById('nece')?.scrollIntoView({ behavior: 'smooth' })} />
            <section id="kime" className="band-iris">
              <div className="wrap">
                <h2>{t('who.title')}</h2>
                <p className="sub">{t('who.sub')}</p>
                <div className="who">
                  <article><span className="wico" aria-hidden>🎗️</span><h3>{t('who.cancer.t')}</h3><p>{t('who.cancer.p')}</p></article>
                  <article><span className="wico" aria-hidden>🤰</span><h3>{t('who.preg.t')}</h3><p>{t('who.preg.p')}</p></article>
                  <article><span className="wico" aria-hidden>🩺</span><h3>{t('who.chronic.t')}</h3><p>{t('who.chronic.p')}</p></article>
                  <article><span className="wico" aria-hidden>🧠</span><h3>{t('who.psych.t')}</h3><p>{t('who.psych.p')}</p></article>
                  <article><span className="wico" aria-hidden>👨‍👩‍👧</span><h3>{t('who.family.t')}</h3><p>{t('who.family.p')}</p></article>
                </div>
              </div>
            </section>
            <section id="nece" className="band-lav">
              <div className="wrap">
                <h2>{t('how.title')}</h2>
                <div className="steps">
                  <article className="step"><b>1</b><h3>{t('how.1.t')}</h3><p>{t('how.1.p')}</p></article>
                  <article className="step"><b>2</b><h3>{t('how.2.t')}</h3><p>{t('how.2.p')}</p></article>
                  <article className="step"><b>3</b><h3>{t('how.3.t')}</h3><p>{t('how.3.p')}</p></article>
                  <article className="step"><b>4</b><h3>{t('how.4.t')}</h3><p>{t('how.4.p')}</p></article>
                </div>
                <div className="trust">
                  <span>{t('trust.sources')}</span><span>{t('trust.private')}</span><span>{t('trust.ads')}</span>
                </div>
              </div>
            </section>
            <div id="login" className="landing-login"><PinLogin onLogin={login} /><CoreLogin /></div>
            <p className="datalink"><button id="dn-link-login" className="linkbtn note" onClick={() => openNote('dn-link-login')}>{t('dataNote.link')}</button></p>
          </div>
        )}

        {user?.role === 'family' && screen.name === 'home' && (
          <NoticeBanner members={db.members}
            notices={familyNotices(db.notices, visibleMembers(db.members, user.fin).map((m) => m.id), user.fin).filter((n) => !n.readBy.includes(user.fin))}
            onRead={(id) => update({ ...db, notices: db.notices.map((n) => (n.id === id ? { ...n, readBy: [...n.readBy, user.fin] } : n)) })}
            onOpen={(id) => setScreen({ name: 'member', id })} seen={(n) => <SeenBadge status={seenStatus(n, doctorConnected(db.myPatients, n.memberId))} />} />
        )}
        {user?.role === 'family' && screen.name === 'home' && (
          <FamilyHome members={db.members.filter((m) => canSee(m, user.fin))} onResearch={research}
            readings={liveReadings(db.readings)} onOpen={(id) => setScreen({ name: 'member', id })}
            onAdd={() => setScreen({ name: 'addMember' })} sub={activeSub(db, user.fin)}
            onPlans={() => setScreen({ name: 'plans' })} onHub={() => setScreen({ name: 'hub' })} limitsFor={(id) => activeLimits(db.limitSets, id)} />
        )}

        {user?.role === 'family' && screen.name === 'hub' && (
          <FamilyHub seen={(n) => <SeenBadge status={seenStatus(n, doctorConnected(db.myPatients, n.memberId))} />} fin={user.fin} members={db.members} notices={db.notices} calendar={db.calendar} docs={db.docs} today={today()}
            onBack={() => setScreen({ name: 'home' })} onOpen={(id) => setScreen({ name: 'member', id })}
            onRead={(id) => update({ ...db, notices: db.notices.map((n) => (n.id === id && !n.readBy.includes(user.fin) ? { ...n, readBy: [...n.readBy, user.fin] } : n)) })}
            onCalendar={(calendar) => update({ ...db, calendar })} onDocs={(docs) => update({ ...db, docs })} />
        )}

        {user?.role === 'admin' && screen.name === 'home' && (
          <AzOnly><AdminPlans config={db.planConfig} today={today()} onSave={(planConfig) => update({ ...db, planConfig })} /></AzOnly>
        )}
        {user?.role === 'admin' && screen.name === 'home' && (
          <AzOnly><AdminSpecialists pros={db.pros} log={db.credLog} adminFin={user.fin} k={db.research.k}
            onChange={(pros, credLog) => update({ ...db, pros, credLog })} onK={(k) => update({ ...db, research: { ...db.research, k } })} /></AzOnly>
        )}
        {user?.role === 'pharmacist' && screen.name === 'home' && (
          <AzOnly><PharmacyDesk fin={user.fin} rxs={db.prescriptions} data={db.pharmacy} onChange={(pharmacy) => update({ ...db, pharmacy })} /></AzOnly>
        )}
        {user?.role === 'nurse' && screen.name === 'home' && (
          <NurseDesk key={user.fin} sign={(pin) => checkPin(user.fin, pin, async (p) => !!keys && (await deriveKeys(user.fin, p)).auth === keys.auth)} fin={user.fin} members={db.members} readings={db.readings} data={db.nurse} onChange={changeNurse}
            onAddReading={(r) => addReading(r) !== null}
            onCancelReading={(id, reason) => setDb((cur) => {
              const r = cur.readings.find((x) => x.id === id); const readings = r && hasConsent(cur.nurse, r.memberId, user.fin) && cancelReading(cur.readings, user.fin, id, reason, localNow(), 'DEMO-PIN')
              if (!readings) return cur; const next = { ...cur, readings, notices: markNotices(cur.notices, readings, id) }; save(next); return next })}
            extra={(id) => <PainCard key={id} memberId={id} fin={user.fin} by="nurse" byName={db.nurse.names[user.fin]} list={db.pain}
              onChange={(f) => setDb((cur) => { if (!hasConsent(cur.nurse, id, user.fin)) return cur; const next = { ...cur, pain: f(cur.pain) }; save(next); return next })} />} />
        )}
        {user?.role === 'researcher' && screen.name === 'home' && (
          <AzOnly><ResearchPanel members={db.members} config={db.research} year={Number(today().slice(0, 4))} /></AzOnly>
        )}
        {user?.role === 'family' && screen.name === 'home' && (
          <ResearchConsent members={db.members.filter((m) => m.ownerFin === user.fin || m.fin === user.fin)} optedIn={db.research.optedIn}
            onChange={(optedIn) => update({ ...db, research: { ...db.research, optedIn } })}
            onDataNote={() => openNote('dn-link-research')} />
        )}

        {user?.role === 'family' && screen.name === 'addMember' && (
          <AddMember onCancel={() => setScreen({ name: 'home' })} onSave={(m) => {
            update({ ...db, members: [...db.members, { ...m, ownerFin: user.fin }] })
            setScreen({ name: 'home' })
          }} existingFins={db.members.map((m) => m.fin)} />
        )}

        {user && screen.name === 'research' && (
          <AzOnly><Research initialProblem={screen.problem} initialContext={screen.context} onBack={() => setScreen({ name: 'home' })}
            clinician={user.role === 'doctor' ? {
              decisions: db.evidenceDecisions.filter((item) => item.reviewerFin === user.fin),
              onDecide: (item) => update({
                ...db,
                evidenceDecisions: [...db.evidenceDecisions, { ...item, id: crypto.randomUUID(), reviewerFin: user.fin, decidedAt: new Date().toISOString() }],
              }),
            } : undefined} /></AzOnly>
        )}

        {user?.role === 'family' && screen.name === 'psych' && (
          <AzOnly><PsychSessions fin={user.fin} sessions={db.sessions} onResearch={research} onBack={() => setScreen({ name: 'home' })}
            onFindPro={() => setScreen({ name: 'pros', kind: 'psixoloq' })} onFamily={() => setScreen({ name: 'family' })}
            name={db.names[user.fin] || 'Psixoloq'} onRename={(n) => update({ ...db, names: { ...db.names, [user.fin]: n } })}
            onSave={(ses) => setDb((cur) => { const next = { ...cur, sessions: [...cur.sessions, ses] }; save(next); return next })}
            onChange={(id, f) => setDb((cur) => { const next = { ...cur, sessions: cur.sessions.map((x) => (x.id === id ? f(x) : x)) }; save(next); return next })} /></AzOnly>
        )}

        {user?.role === 'family' && screen.name === 'family' && (
          <AzOnly><FamilyPsych fin={user.fin} members={db.members} sessions={db.sessions} reports={db.familyReports}
            onBack={() => setScreen({ name: 'psych' })} onFindPro={() => setScreen({ name: 'pros', kind: 'psixoloq' })}
            onSave={(r) => setDb((cur) => { const next = { ...cur, familyReports: [...cur.familyReports, r] }; save(next); return next })} /></AzOnly>
        )}

        {user?.role === 'family' && screen.name === 'pros' && (
          <ProDirectory key={screen.kind ?? 'all'} pros={db.pros.filter(bookable)} apps={db.appointments} reviews={db.reviews} fin={user.fin} initialKind={screen.kind}
            onBack={() => setScreen({ name: 'home' })}
            onBook={(a) => setDb((cur) => { const next = { ...cur, appointments: [...cur.appointments, a] }; save(next); return next })} />
        )}
        {user?.role === 'family' && screen.name === 'home' && (
          <MyAppointments apps={db.appointments} pros={db.pros} reviews={db.reviews} fin={user.fin}
            onReview={(r) => update({ ...db, reviews: [...db.reviews, r] })}
            onCancel={(id) => update({ ...db, appointments: db.appointments.map((a) => (a.id === id ? { ...a, status: 'ləğv edilib' } : a)) })} />
        )}

        {(user?.role === 'doctor' || user?.role === 'psychologist') && screen.name === 'home' && (
          <ProDesk key={user.fin} fin={user.fin} kind={user.role === 'doctor' ? 'həkim' : 'psixoloq'} pros={db.pros} apps={db.appointments} reviews={db.reviews}
            onSave={(p) => update({ ...db, pros: [...db.pros.filter((x) => x.id !== p.id), afterOwnEdit(db.pros.find((x) => x.id === p.id), p)] })} />
        )}

        {user?.role === 'psychologist' && screen.name === 'home' && (
          <AzOnly><PsychWorkspace extra={(id) => hasGrant(db.psychology, id, user.fin, 'medicines') && <GivenList memberId={id} data={db.nurse} />} fin={user.fin} pros={db.pros} members={db.members} data={db.psychology} today={today()} onChange={(psychology) => update({ ...db, psychology })} /></AzOnly>
        )}
        {blocked && (screen.name === 'home' || screen.name === 'member') && (
          <section className="card"><p role="status">{tx('Profiliniz dayandırılıb — pasiyent məlumatları açılmır. Suallar üçün administratora yazın.')}</p></section>
        )}
        {(user?.role === 'psychologist' || (user?.role === 'doctor' && !blocked)) && screen.name === 'home' && (
          <AzOnly><PsychologistView sessions={db.sessions} members={db.members} history={db.history} psych={db.psych} plans={db.carePlans} pros={db.pros} grants={db.psychology}
            me={{ fin: user.fin, role: user.role === 'doctor' ? 'həkim' : 'psixoloq', name: db.pros.find((p) => p.fin === user.fin)?.name }}
            onPlan={(p) => update({ ...db, carePlans: [...db.carePlans, p] })} /></AzOnly>
        )}

        {user?.role === 'family' && screen.name === 'advisor' && (
          <AzOnly><Advisor hasSub={!!activeSub(db, user.fin)} onPlans={() => setScreen({ name: 'plans' })}
            onBack={() => setScreen({ name: 'home' })} /></AzOnly>
        )}

        {user?.role === 'family' && screen.name === 'plans' && (
          <Plans sub={activeSub(db, user.fin)} price={(p) => planPrice(db.planConfig, p)} onBack={() => setScreen({ name: 'home' })} onChoose={(plan) => {
            const cur = activeSub(db, user.fin)
            const start = cur ? cur.end : today()
            const sub: Subscription = { ownerFin: user.fin, plan, start: cur ? cur.start : start, end: addPlan(start, plan) }
            update({ ...db, subs: [...db.subs.filter((x) => x.ownerFin !== user.fin), sub] })
          }} />
        )}

        {user?.role === 'doctor' && !blocked && screen.name === 'home' && (
          <AzOnly><DoctorSearch members={db.members} onOpen={(id) => {
            update({ ...db, myPatients: addToMyPatients(db.myPatients, user.fin, id) })
            setScreen({ name: 'member', id })
          }} /></AzOnly>
        )}
        {user?.role === 'doctor' && !blocked && screen.name === 'home' && (
          <AzOnly><MyPatients members={db.members} ids={db.myPatients[user.fin] ?? []} readings={liveReadings(db.readings)} notices={db.notices}
            fin={user.fin} today={today()} onOpen={(id) => setScreen({ name: 'member', id })} /></AzOnly>
        )}

        {user && !blocked && screen.name === 'member' && (() => {
          const m = db.members.find((x) => x.id === screen.id)
          if (!m) return null
          return (
            <MemberPage key={m.id} member={m} canEdit={user.role === 'family'}
              doctorTools={user.role === 'doctor' ? (
                <AzOnly>
                  <DoctorAlerts me={user.fin} notices={db.notices.filter((n) => n.memberId === m.id)}
                    onAck={(id) => update({ ...db, notices: db.notices.map((n) => (n.id === id && !n.readBy.includes(user.fin) ? ackByDoctor(n, user.fin, new Date().toISOString()) : n)) })} />
                  <ThresholdEditor key={m.id} member={m} sets={db.limitSets} me={user.fin} today={today()}
                    onChange={(limitSets) => update({ ...db, limitSets })} />
                  <ClinicalNotes memberId={m.id} notes={db.clinicalNotes} me={user.fin} onChange={(clinicalNotes) => update({ ...db, clinicalNotes })} />
                </AzOnly>
              ) : null}
              limits={activeLimits(db.limitSets, m.id)}
              careGap={user.role === 'family' ? <CareGapCard gap={careGap(db.myPatients, db.limitSets, m.id)} /> : null}
              labReports={<>{user.role === 'family' && (m.ownerFin === user.fin || m.fin === user.fin) ? (
                <LabReports key={m.id} reports={m.labReports ?? []}
                  onChange={(labReports) => update({ ...db, members: db.members.map((x) => x.id === m.id ? { ...x, labReports } : x) })} />
              ) : null}
              <RxPanel memberId={m.id} fin={user.fin} role={user.role} treating={(db.myPatients[user.fin] ?? []).includes(m.id)}
                all={db.prescriptions} today={today()} now={() => localNow()} onChange={(prescriptions) => update({ ...db, prescriptions })}
                extra={(rx) => <RxQr rx={rx} data={db.pharmacy} canIssue={user.role === 'family' && (m.ownerFin === user.fin || m.fin === user.fin)} onChange={(pharmacy) => update({ ...db, pharmacy })} />} />
              {user.role === 'family' && (m.ownerFin === user.fin || m.fin === user.fin) && (
                <SupplyCard memberId={m.id} data={db.pharmacy} onChange={(pharmacy) => update({ ...db, pharmacy })} />)}
              {(user.role === 'doctor' || (user.role === 'family' && canSee(m, user.fin))) && (
                <PainCard memberId={m.id} fin={user.fin} list={db.pain} onChange={changePain} byName={m.contacts?.find((c) => c.fin === user.fin)?.name} by={user.role === 'doctor' ? undefined : m.fin === user.fin ? 'self' : 'relative'} />)}
              {(user.role === 'doctor' || (user.role === 'family' && mayConsent(m, user.fin))) && <NurseCard member={m} fin={user.fin} data={db.nurse} onChange={changeNurse} />}
              <PsychPatientCard onDataNote={() => openNote('dn-link-psych')} member={m} pros={db.pros} data={db.psychology} today={today()} onChange={(psychology) => update({ ...db, psychology })}
                viewer={{ fin: user.fin, role: user.role, isPatient: user.role === 'family' && m.fin === user.fin }} />
              <ChronicCard member={m} readings={liveReadings(db.readings)} data={db.psychology} canEdit={user.role === 'family' || user.role === 'doctor'}
                onChange={(psychology) => update({ ...db, psychology })} /></>}
              readings={liveReadings(db.readings).filter((r) => r.memberId === m.id)}
              psych={db.psych.filter((c) => c.memberId === m.id)} isDoctor={user.role === 'doctor'}
              onAddPsych={(c) => update({ ...db, psych: [...db.psych, c] })}
              onBack={() => setScreen({ name: 'home' })}
              onAddReading={addReading} onResearch={research}
              events={db.history.filter((e) => e.memberId === m.id)}
              onAddEvent={(e) => update({ ...db, history: [...db.history, e] })}
              onRemoveEvent={(id) => update({ ...db, history: db.history.filter((e) => e.id !== id) })}
              onMeds={(meds) => update({ ...db, members: db.members.map((x) => (x.id === m.id ? { ...x, meds } : x)) })}
              onContacts={(c) => update({ ...db, members: db.members.map((x) => (x.id === m.id ? { ...x, contacts: c } : x)) })}
              onSms={(on) => update({ ...db, members: db.members.map((x) => (x.id === m.id ? { ...x, smsSandbox: on } : x)) })} />
          )
        })()}
      </main>

      <footer className="disclaimer">
        {t('footer.1')} <b>103</b>{t('footer.2')}{' '}
        {t('footer.3')} <b>{t('footer.demo')}</b> {t('footer.4')}
      </footer>
    </div>
  )
}

function StatusBadge({ readings, limits }: { readings: DialysisReading[]; limits: { L: Limits; source: string } }) {
  const { tx } = useI18n()
  const alerts = latestAlerts(readings, limits.L, limits.source)
  const lvl = readings.length ? worst(alerts) : 'ok'
  return <span className={'badge ' + lvl}>{tx(readings.length ? LEVEL_TEXT[lvl] : 'Ölçmə yoxdur')}</span>
}

function FamilyHome({ members, readings, onOpen, onAdd, sub, onPlans, onResearch, onHub, limitsFor }: {
  members: Member[]; readings: DialysisReading[]; onOpen: (id: string) => void; onAdd: () => void
  sub?: Subscription; onPlans: () => void; onResearch: (q: string) => void; onHub: () => void
  limitsFor: (memberId: string) => { L: Limits; source: string }
}) {
  const { tx } = useI18n()
  const problems = members
    .map((m) => ({ m, alerts: latestAlerts(readings.filter((r) => r.memberId === m.id), limitsFor(m.id).L, limitsFor(m.id).source) }))
    .filter((x) => worst(x.alerts) !== 'ok')
  return (
    <section>
      {problems.map(({ m, alerts }) => (
        <div key={m.id} className={'alertbox ' + worst(alerts)} role="alert">
          <h2>⚠ {m.name}</h2>
          <AlertList alerts={alerts} onResearch={onResearch} />
          <button className="big" onClick={() => onOpen(m.id)}>{tx('Ətraflı bax')}</button>
        </div>
      ))}
      <div className="subbar">
        <span>{sub ? tx('Abunə: {plan}, {date} tarixinədək', { plan: tx(sub.plan === 'monthly' ? 'aylıq' : 'illik'), date: sub.end }) : tx('Abunə yoxdur')}</span>
        <button onClick={onPlans}>{tx(sub ? 'Abunəni idarə et' : 'Abunə ol (aylıq / illik)')}</button>
      </div>
      <button className="big hubbtn" onClick={onHub}>{tx('Ailə paneli: xəbərdarlıqlar, təqvim, sənədlər')}</button>
      <h2>{tx('Ailə üzvləri')}</h2>
      {members.length === 0 && <p>{tx('Hələ heç kim əlavə edilməyib.')}</p>}
      <div className="list">
        {members.map((m) => (
          <button key={m.id} className="memberrow" onClick={() => onOpen(m.id)}>
            <span className="mname">{m.name}</span>
            <span className="msub">{tx('Dializ')} · {tx('FİN')} {m.fin}</span>
            <StatusBadge readings={readings.filter((r) => r.memberId === m.id)} limits={limitsFor(m.id)} />
          </button>
        ))}
      </div>
      <button className="primary big" onClick={onAdd}>{tx('+ Ailə üzvü əlavə et')}</button>
    </section>
  )
}

function AddMember({ onSave, onCancel, existingFins }: {
  onSave: (m: Omit<Member, 'ownerFin'>) => void; onCancel: () => void; existingFins: string[]
}) {
  const { tx } = useI18n()
  const [name, setName] = useState('')
  const [fin, setFin] = useState('')
  const [year, setYear] = useState('')
  const [err, setErr] = useState('')
  const submit = () => {
    const f = normFin(fin)
    if (!name.trim()) return setErr('Adı yazın')
    if (!isValidFin(f)) return setErr('FİN kod 7 simvol olmalıdır')
    if (existingFins.includes(f)) return setErr('Bu FİN kod artıq əlavə edilib')
    if (year && !validBirthYear(year, today())) return setErr('Doğum ilini düzgün yazın (məs. 1950)')
    onSave({ id: uid(), name: name.trim(), fin: f, birthYear: Number(year) || undefined, condition: 'dializ' })
  }
  return (
    <section className="card narrow">
      <h2>{tx('Ailə üzvü əlavə et')}</h2>
      <label htmlFor="n">{tx('Adı')}</label>
      <input id="n" value={name} onChange={(e) => setName(e.target.value)} />
      <label htmlFor="f">{tx('FİN kodu')}</label>
      <input id="f" value={fin} maxLength={7} onChange={(e) => setFin(e.target.value.toUpperCase())} />
      <label htmlFor="y">{tx('Doğum ili (istəyə görə)')}</label>
      <input id="y" value={year} inputMode="numeric" maxLength={4} onChange={(e) => setYear(e.target.value.replace(/\D/g, ''))} />
      <label>{tx('Xəstəlik')}</label>
      <p className="fixed">{tx('Dializ (böyrək çatışmazlığı)')}</p>
      {err && <p className="error" role="alert">{tx(err)}</p>}
      <div className="row">
        <button className="primary big" onClick={submit}>{tx('Yadda saxla')}</button>
        <button className="big" onClick={onCancel}>{tx('Geri')}</button>
      </div>
    </section>
  )
}

function DoctorSearch({ members, onOpen }: { members: Member[]; onOpen: (id: string) => void }) {
  const [fin, setFin] = useState('')
  const [msg, setMsg] = useState('')
  const search = () => {
    const m = members.find((x) => x.fin === normFin(fin))
    if (m) onOpen(m.id)
    else setMsg('Bu FİN kodla pasiyent tapılmadı')
  }
  return (
    <section className="card narrow">
      <h2>Pasiyenti tap</h2>
      <label htmlFor="pf">Pasiyentin FİN kodu</label>
      <input id="pf" value={fin} maxLength={7} onChange={(e) => { setFin(e.target.value.toUpperCase()); setMsg('') }}
        onKeyDown={(e) => e.key === 'Enter' && search()} />
      {msg && <p className="error" role="alert">{msg}</p>}
      <button className="primary big" onClick={search}>Göstər</button>
      <p className="hint">Demo: serverdə axtarış yalnız müalicə əlaqəsi və ya pasiyentin razılığı ilə, məqsəd göstərilərək və audit ilə işləyir.</p>
    </section>
  )
}

/** localStorage when available (the draft is optional; private mode / SSR must not break the form). */
const storage = () => { try { return globalThis.localStorage ?? null } catch { return null } }

const EMPTY = { weightBefore: '', weightAfter: '', sysBefore: '', diaBefore: '', sysAfter: '', diaAfter: '', pulse: '', ufLiters: '' }
const FIELDS: [keyof typeof EMPTY, string][] = [
  ['weightBefore', 'Çəki dializdən ƏVVƏL (kq)'], ['weightAfter', 'Çəki dializdən SONRA (kq)'],
  ['sysBefore', 'Təzyiq əvvəl — yuxarı'], ['diaBefore', 'Təzyiq əvvəl — aşağı'],
  ['sysAfter', 'Təzyiq sonra — yuxarı'], ['diaAfter', 'Təzyiq sonra — aşağı'],
  ['pulse', 'Nəbz'], ['ufLiters', 'Ölçülmüş maye çəkilməsi (L), istəyə bağlı'],
]
const PROBLEM_TEXT: Record<Problem['code'], string> = {
  required: 'Vacib xanaları rəqəmlə doldurun (maye çəkilməsi istəyə bağlıdır)',
  range: 'Bəzi dəyərlər mümkün aralıqdan kənardır — yazılışı yoxlayın',
  bp: 'Təzyiqin yuxarı rəqəmi aşağı rəqəmdən böyük olmalıdır',
  date: 'Tarixi düzgün yazın',
  future: 'Tarix gələcəkdə ola bilməz',
  number: 'Maye çəkilməsini yalnız rəqəmlə yazın (məs. 2,1) və ya boş saxlayın',
}
const NUMERIC_ONLY = new Set<FormKey>(['sysBefore', 'diaBefore', 'sysAfter', 'diaAfter', 'pulse'])

function MemberPage({ member, readings, psych, isDoctor, canEdit, onBack, onAddReading, onAddPsych, onResearch, onContacts, onSms, events, onAddEvent, onRemoveEvent, onMeds, labReports, doctorTools, limits, careGap: gapCard }: {
  doctorTools: React.ReactNode; careGap?: React.ReactNode; limits: { L: Limits; source: string }
  events: MedEvent[]; onAddEvent: (e: MedEvent) => void; onRemoveEvent: (id: string) => void; onMeds: (m: string[]) => void
  member: Member; readings: DialysisReading[]; psych: PsychCheck[]; isDoctor: boolean; canEdit: boolean
  onBack: () => void; onAddReading: (r: DialysisReading) => Member['contacts'] | null; onAddPsych: (c: PsychCheck) => void
  onResearch: (q: string) => void; onContacts: (c: NonNullable<Member['contacts']>) => void; onSms: (on: boolean) => void
  labReports: React.ReactNode
}) {
  // #70: the SMS line is fixed at save time, from the same member state the notice was created with
  const [sent, setSent] = useState<{ to: NonNullable<Member['contacts']>; sms: 'sandbox' | 'noPhone' | 'off' } | null>(null)
  const sorted = [...readings].reverse().sort((a, b) => b.date.localeCompare(a.date))
  // #65: restore an autosaved draft (form fields only) so nothing typed is lost on reload / back
  const { t, tx, lang } = useI18n()
  const [restored] = useState(() => loadDraft(storage(), member.id))
  const [draftNote, setDraftNote] = useState(!!restored)
  const [announce, setAnnounce] = useState(false)   // filled after mount so screen readers announce the status
  const [confirmClear, setConfirmClear] = useState(false)
  const [form, setForm] = useState(restored ? restored.fields : EMPTY)
  const [date, setDate] = useState(() => restoredDate(restored, today()))
  const [feelsBad, setFeelsBad] = useState(restored?.feelsBad ?? false)
  const [note, setNote] = useState(restored?.note ?? '')
  const [chatText, setChatText] = useState(restored?.chat ?? '')
  // #67 fields copied from the last session and not edited since; saving them needs a confirmation
  const [copied, setCopied] = useState<FormKey[]>(restored?.copied ?? [])
  const [confirmCopy, setConfirmCopy] = useState(false)
  const [err, setErr] = useState('')
  useEffect(() => { if (canEdit) saveDraft(storage(), member.id, { fields: form, date, feelsBad, note, chat: chatText, copied }) },
    [canEdit, member.id, form, date, feelsBad, note, chatText, copied])
  useEffect(() => {
    if (!restored) return
    const id = setTimeout(() => setAnnounce(true), 150)
    return () => clearTimeout(id)
  }, [restored])
  const resetEntry = () => {
    setForm(EMPTY); setCopied([]); setConfirmCopy(false); setDate(today()); setFeelsBad(false); setNote(''); setChatText(''); setErr(''); setDraftNote(false); setConfirmClear(false)
    clearDraft(storage(), member.id)
  }
  const discardDraft = () => (confirmClear ? resetEntry() : setConfirmClear(true))

  const last = latest(readings)
  const copyLast = () => {
    if (!last) return
    const p = prefillInto(form, last)
    setForm(p.fields); setCopied([...new Set([...copied, ...p.copied])]); setConfirmCopy(false); setErr('')
    document.getElementById(p.copied[0] ?? 'weightBefore')?.focus()
  }
  const save = (d: Draft, bad: boolean, text: string): string | null => {
    const problems = validate(d, date)
    if (problems.length) return PROBLEM_TEXT[problems[0].code]
    const notified = onAddReading({ id: uid(), memberId: member.id, date, feelsBad: bad, note: text, ...(d as Required<Omit<Draft, 'ufLiters' | 'feelsBad'>>),
      ufLiters: d.ufLiters, source: 'PATIENT', verification: 'UNVERIFIED' })
    const sms = smsStatus(member) === 'sandbox' ? 'sandbox' : member.smsSandbox ? 'noPhone' : 'off'
    setSent(notified ? { to: notified, sms } : null)
    return null
  }
  const draftFromForm = (): Draft => Object.fromEntries(Object.entries(form).map(([k, v]) => [k, num(String(v))])) as Draft
  const submit = () => {
    if (copied.length && !confirmCopy) { setErr(''); setConfirmCopy(true); return }
    const problem = save(draftFromForm(), feelsBad, note)
    if (problem === PROBLEM_TEXT.number) document.getElementById('ufLiters')?.focus()
    if (problem) return setErr(problem)
    resetEntry()
  }
  const [chatErr, setChatErr] = useState('')
  const formDraft = draftFromForm()
  const ufError = err === PROBLEM_TEXT.number && Number.isNaN(formDraft.ufLiters) // shown at its own field, until it is corrected
  const formWeightChange = formDraft.weightBefore !== undefined && formDraft.weightAfter !== undefined
    && !Number.isNaN(formDraft.weightBefore) && !Number.isNaN(formDraft.weightAfter)
    ? weightChange({ weightBefore: formDraft.weightBefore, weightAfter: formDraft.weightAfter }) : null

  return (
    <section>
      <button className="big" onClick={onBack}>{tx('← Geri')}</button>
      <h2>{member.name}</h2>
      <p className="msub">{tx('FİN')} {member.fin}{member.birthYear ? ` · ${member.birthYear}` : ''} · {tx('Dializ')}</p>

      {isDoctor && <AzOnly><DoctorSummary member={member} readings={readings} psych={psych} limits={limits} /></AzOnly>}
      {doctorTools}
      {gapCard}
      {isDoctor && <AzOnly><RxCheck member={member} events={events} readings={readings} /></AzOnly>}
      <History member={member} events={events} canEdit={canEdit} isDoctor={isDoctor} onAdd={onAddEvent} onRemove={onRemoveEvent} onMeds={onMeds} />
      {labReports}

      {(() => {
        const a = latestAlerts(readings, limits.L, limits.source)
        if (!readings.length) return null
        return (
          <div className={'alertbox ' + worst(a)}>
            <h3>{tx('Son vəziyyət: {level}', { level: tx(LEVEL_TEXT[worst(a)]) })}</h3>
            {a.length > 0 && <AlertList alerts={a} onResearch={onResearch} />}
            <p className="hint">{tx('Hədd:')} <b>{tx(limits.source)}</b>. {tx('İzahlar ümumi tibbi məlumatdır; hədləri və qərarı həkim təyin edir.')}</p>
          </div>
        )
      })()}

      <DialysisTrends readings={readings} />

      {canEdit && (
        <div className="card">
          <h3>{tx('Bugünkü dializ nəticəsini yaz')}</h3>
          <p className="hint draftnote" role="status">{draftNote && announce ? t('draft.restored') : ''}</p>
          {draftNote && (
            <button type="button" className="draftclear" onClick={discardDraft}>{confirmClear ? t('draft.confirm') : t('draft.clear')}</button>
          )}
          <label htmlFor="d">{tx('Tarix')}</label>
          <input id="d" type="date" value={date} onChange={(e) => { setDate(e.target.value); setErr(''); setChatErr('') }} />
          {last && (
            <button type="button" className="big copylast" onClick={copyLast}>{tx('↺ Boş xanalara son seansın rəqəmlərini köçür ({date})', { date: last.date })}</button>
          )}
          <p className="hint copynote" id="copyhint" aria-live="polite">{copied.length ? tx('{date} seansından köçürülüb (işarəli xanalar). Bu seansda fərqli olanları dəyişin.', { date: last?.date ?? tx('Son') }) : ''}</p>
          <div className="grid numgrid">
            {FIELDS.map(([k, label]) => (
              <div key={k} className={(k === 'ufLiters' ? 'wide ' : '') + (copied.includes(k) ? 'copied' : '')}>
                <label htmlFor={k}>{tx(label)}</label>
                <input id={k} inputMode={NUMERIC_ONLY.has(k) ? 'numeric' : 'decimal'} enterKeyHint="next" value={form[k]}
                  aria-describedby={[copied.includes(k) ? 'copyhint' : '', k === 'ufLiters' ? 'uf-hint' : '', k === 'ufLiters' && ufError ? 'uf-err' : ''].filter(Boolean).join(' ') || undefined}
                  aria-invalid={k === 'ufLiters' && ufError ? true : undefined}
                  onChange={(e) => { setForm({ ...form, [k]: e.target.value }); setCopied(copied.filter((x) => x !== k)); setConfirmCopy(false); setErr('') }}
                  onKeyDown={(e) => {
                    if (e.key !== 'Enter') return
                    e.preventDefault()
                    const n = nextField(k)
                    // after the last number go to "feels unwell" (it affects the alert), never straight to saving
                    document.getElementById(n ?? 'fb')?.focus()
                  }} />
                {k === 'ufLiters' && <p className="hint" id="uf-hint">{tx('Aparat və ya heyət göstərirsə yazın; çəki fərqindən hesablanmır.')}</p>}
                {k === 'ufLiters' && ufError && <p className="error" id="uf-err" role="alert">{tx(err)}</p>}
              </div>
            ))}
          </div>
          {formWeightChange !== null && (
            <p className="hint weightnote" aria-live="polite">{tx('Çəki fərqi: {kg} kq — bu, ölçülmüş maye çəkilməsi deyil.', { kg: formWeightChange })}</p>
          )}
          <label className="check">
            <input id="fb" type="checkbox" checked={feelsBad} onChange={(e) => setFeelsBad(e.target.checked)} />
            {tx('Özünü pis hiss edir')}
          </label>
          <label htmlFor="nt">{tx('Qeyd')}</label>
          <input id="nt" value={note} onChange={(e) => setNote(e.target.value)} />
          {err && err !== PROBLEM_TEXT.number && <p className="error" role="alert">{tx(err)}</p>}
          {confirmCopy && copied.length > 0 && (
            <div className="alertbox warn copyconfirm" role="alert">
              <p><b>{tx('Bu rəqəmlər {date} seansından köçürülüb və dəyişdirilməyib:', { date: last?.date ?? tx('Son') })}</b> {FIELDS.filter(([k]) => copied.includes(k)).map(([, l]) => tx(l)).join('; ')}.</p>
              <p>{tx('Bugünkü seansda da eynidirsə, təsdiqləyin. Deyilsə, həmin xanaları düzəldin.')}</p>
            </div>
          )}
          <button className="primary big" onClick={submit}>{tx(confirmCopy && copied.length ? 'Bəli, bugünkü seansda da belədir — saxla' : 'Yadda saxla')}</button>
        </div>
      )}

      {canEdit && (
        <ChatEntry problems={tx(chatErr)} text={chatText} onTextChange={(s) => { setChatText(s); setChatErr('') }}
          onConfirm={(d) => {
            const problem = save(d, !!d.feelsBad, '')
            setChatErr(problem ?? '')
            return problem === null
          }}
          onEdit={(d) => {
            setForm({ ...EMPTY, ...Object.fromEntries(Object.entries(d).filter(([k]) => k in EMPTY).map(([k, v]) => [k, String(v)])) })
            setCopied([]); setConfirmCopy(false); setErr(''); setChatErr('')
            setFeelsBad(!!d.feelsBad)
            document.getElementById('weightBefore')?.focus()
          }} />
      )}

      {sent && (
        <div className="alertbox danger" role="alert">
          <h3>{tx('🚨 Təhlükəli nəticə — xəbərdarlıq göndərildi')}</h3>
          <p>{tx('Kimə: {to}. Onlar FİN kodu ilə daxil olanda ekranlarında görəcəklər (tətbiqdaxili bildiriş).', { to: sent.to.map((c) => `${c.name} (${typed(lang, c.relation)})`).join(', ') || tx('yaxın əlavə edilməyib') })}</p>
          <p className="smsnote">{tx(sent.sms === 'sandbox' ? 'SMS sandbox rejimində qeyd olundu — demoda real SMS göndərilmir.'
            : sent.sms === 'noPhone' ? 'SMS seçilib, amma yaxınların telefon nömrəsi yoxdur — yalnız tətbiqdaxili bildiriş.'
            : 'SMS göndərilmədi: yalnız tətbiqdaxili bildiriş seçilib.')}</p>
          <a className="callbtn" href="tel:103">📞 103</a>
        </div>
      )}

      {canEdit && <Contacts member={member} onSave={onContacts} onSms={onSms} />}

      {canEdit && <PsychForm memberId={member.id} onSave={onAddPsych} />}

      <h3>{tx('Tarixçə')}</h3>
      <div className="tablewrap" tabIndex={0} role="region" aria-label={tx('Dializ tarixçəsi')}>
        <table>
          <thead>
            <tr><th>{tx('Tarix')}</th><th>{tx('Çəki əvvəl / sonra')}</th><th>{tx('Çəki fərqi')}</th><th>{tx('Təzyiq əvvəl')}</th><th>{tx('Təzyiq sonra')}</th><th>{tx('Nəbz')}</th><th>{tx('Ölçülmüş maye')}</th><th>{tx('Yoxlanıb')}</th><th>{tx('Vəziyyət')}</th></tr>
          </thead>
          <tbody>
            {sorted.map((r) => {
              const lvl = worst(checkReading(r, previousSession(readings, r), limits.L, limits.source))
              return (
                <tr key={r.id}>
                  <td>{r.date || '—'}</td><td>{r.weightBefore} / {r.weightAfter}</td><td>{weightChange(r)} {tx('kq')}</td>
                  <td>{r.sysBefore}/{r.diaBefore}</td><td>{r.sysAfter}/{r.diaAfter}</td>
                  <td>{r.pulse}</td><td>{r.ufLiters == null ? '—' : `${r.ufLiters} L`}</td>
                  <td>{tx(isReviewed(r) ? 'həkim' : 'yox')}</td>
                  <td><span className={'badge ' + lvl}>{tx(LEVEL_TEXT[lvl])}</span></td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </section>
  )
}
