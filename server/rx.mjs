// Resept yoxlaması: yazılan dərman × pasiyentin keçmişi (xəstəliklər, müalicələr, orqanlar, dərmanlar, yaş).
// Mənbə: rəsmi dərman təlimatları (FDA etiketi, openFDA / DailyMed). Hər xatırlatmanın sitatı təlimatda SÖZBƏSÖZ yoxlanılır.
import { gemini } from './gemini.mjs'
import { verifyQuote } from './evidence.mjs'

const FDA = 'https://api.fda.gov/drug/label.json'
const SECTIONS = [
  ['boxed_warning', 'Qutulu xəbərdarlıq'],
  ['contraindications', 'Əks-göstərişlər'],
  ['warnings_and_cautions', 'Xəbərdarlıqlar'],
  ['warnings', 'Xəbərdarlıqlar'],
  ['drug_interactions', 'Dərman qarşılıqlı təsirləri'],
  ['use_in_specific_populations', 'Xüsusi qruplar (hamiləlik, uşaq, yaşlı, böyrək, qaraciyər)'],
  ['pediatric_use', 'Uşaqlarda istifadə'],
  ['geriatric_use', 'Yaşlılarda istifadə'],
  ['pregnancy', 'Hamiləlik'],
  ['do_not_use', 'İstifadə etməyin'],
  ['ask_doctor', 'Həkimə soruşun'],
  ['pregnancy_or_breast_feeding', 'Hamiləlik və əmizdirmə'],
]

const strip = (s) => s.replace(/\s+/g, ' ').trim()

async function label(generic) {
  const q = (extra) => `${FDA}?limit=1&search=${encodeURIComponent(`openfda.generic_name:"${generic}"${extra}`)}`
  for (const url of [q(' AND _exists_:contraindications'), q('')]) {
    let res
    for (let attempt = 0; attempt < 3; attempt++) { // openFDA bəzən 500/429 verir — qısa fasilə ilə təkrar
      res = await fetch(url, { signal: AbortSignal.timeout(20_000) }).catch(() => null)
      if (res && (res.ok || res.status === 404)) break
      await new Promise((r) => setTimeout(r, 1500 * (attempt + 1)))
    }
    if (!res?.ok) { if (res?.status !== 404) console.warn(`openFDA ${res?.status ?? 'şəbəkə'}: ${generic}`); continue }
    const r = (await res.json()).results?.[0]
    if (!r) continue
    const sections = SECTIONS.filter(([k]) => r[k]?.[0]).map(([k, name]) => ({ key: k, name, text: strip(r[k].join(' ')).slice(0, 9000) }))
    const setid = r.openfda?.spl_set_id?.[0] || r.set_id
    return { generic, brand: r.openfda?.brand_name?.[0] || '', sections, url: setid ? `https://dailymed.nlm.nih.gov/dailymed/lookup.cfm?setid=${setid}` : null }
  }
  return null
}

/**
 * @param {{drugs: string[], patient: {age?: number, sex?: string, pregnant?: boolean, history: {date: string, text: string, organ?: string}[], currentMeds: string[], recent?: string}}} input
 */
export async function checkRx({ drugs, patient }) {
  // 1. Ticarət adı → təsiredici maddə (ingiliscə generic). Sonra FDA-da tapılırsa "təsdiqlənib".
  const map = await gemini({
    json: true,
    system: `Dərman adlarını (Azərbaycan/Türkiyə/Rusiya ticarət adları ola bilər) təsiredici maddəyə çevir: ingiliscə INN/generic ad, kiçik hərflə.
Kombinə dərmanda bütün maddələri yaz. Bilmirsənsə "unknown" yaz — TƏXMİN ETMƏ.
Hər sətir üçün eyni sırada bir element qaytar; "i" sətrin nömrəsidir (1-dən).
JSON: {"items":[{"i":1,"input":"Nurofen","ingredients":["ibuprofen"],"class":"NSAİD (qeyri-steroid iltihab əleyhinə)"}]}`,
    messages: [{ role: 'user', text: [...drugs, ...patient.currentMeds.map((m) => `${m} (hazırda qəbul edir)`)].map((d, i) => `${i + 1}. ${d}`).join('\n') }],
  })
  const items = Array.isArray(map) ? map : Array.isArray(map.items) ? map.items : []
  const pick = (d, idx) => items.find((x) => Number(x.i) === idx + 1)
    || items.find((x) => String(x.input || '').toLowerCase().includes(d.toLowerCase().split(' ')[0])) || items[idx] || {}
  if (!items.length) console.warn('rx: ad xəritəsi boşdur', JSON.stringify(map).slice(0, 300))
  const prescribed = drugs.map((d, idx) => {
    const it = pick(d, idx)
    return { input: d, ingredients: (it.ingredients || []).map((s) => String(s).toLowerCase()).filter((s) => s && s !== 'unknown'), cls: String(it.class || '') }
  })
  const current = patient.currentMeds.map((d, idx) => {
    const it = pick(d, drugs.length + idx)
    return { input: d, ingredients: (it.ingredients || []).map((s) => String(s).toLowerCase()).filter((s) => s && s !== 'unknown') }
  })

  // 2. Rəsmi təlimatlar
  const labels = {}
  await Promise.all([...new Set(prescribed.flatMap((p) => p.ingredients))].map(async (g) => { labels[g] = await label(g).catch(() => null) }))

  // 3. Xatırlatmalar — hər dərman üçün ayrıca, yalnız təlimat mətnindən
  const H = patient.history.map((h, i) => ({ id: `H${i + 1}`, ...h }))
  const patientText = [
    patient.age != null && `Yaş: ${patient.age}`, patient.sex && `Cins: ${patient.sex}`, patient.pregnant && 'Hamilədir',
    `Keçmiş (tarixçə):\n${H.map((h) => `${h.id}: ${h.date} — ${h.text}${h.organ ? ` [orqan: ${h.organ}]` : ''}`).join('\n') || '—'}`,
    `Hazırda qəbul etdiyi dərmanlar: ${current.map((c) => `${c.input} (${c.ingredients.join(', ') || '?'})`).join('; ') || '—'}`,
    patient.recent && `Son ölçmələr: ${patient.recent}`,
  ].filter(Boolean).join('\n')

  const results = []
  for (const p of prescribed) {
    const found = p.ingredients.map((g) => labels[g]).filter(Boolean)
    if (!found.length) { results.push({ drug: p.input, ingredients: p.ingredients, cls: p.cls, verified: false, incomplete: null, reminders: [], sources: [] }); continue }
    const labelText = found.map((l) => l.sections.map((s) => `### ${l.generic} — ${s.name}\n${s.text}`).join('\n\n')).join('\n\n')
    const out = await gemini({
      json: true,
      system: `Sən həkimə resept yazarkən xatırlatma hazırlayan klinik farmakoloq köməkçisisən.
Pasiyentin keçmişini (H1, H2...), yaşını, hamiləliyini və hazırkı dərmanlarını RƏSMİ DƏRMAN TƏLİMATI ilə müqayisə et.
Hər uyğunluq üçün xatırlatma yaz — YALNIZ təlimatda həmin riskin açıq yazıldığı halda:
- "quote": təlimatdan 1 cümləni HƏRFİ, SÖZBƏSÖZ kopyala (dəyişmə, qısaltma).
- "historyRef": aid olan keçmiş qeydi (H1...), yaş/hamiləlik üçün "yaş" və ya "hamiləlik", dərman qarşılıqlı təsiri üçün "dərman: <ad>".
- "organ": təsirə məruz qalan orqan/sistem (Azərbaycanca).
- "text": həkimə qısa qeyd, Azərbaycanca, məs. "Bu dərmanda X maddəsi var; pasiyentdə 2025-ci ildə mədə xorası olub."
- "check": "... yoxlanmasını nəzərə almağı tövsiyə edərdim" formasında ehtiyatlı tövsiyə (təlimata əsasən).
- "severity": "yüksək" (əks-göstəriş/qutulu xəbərdarlıq) və ya "orta".
Uyğunluq yoxdursa boş massiv. Uydurma. JSON: {"reminders":[{"historyRef":"H1","organ":"mədə","text":"...","check":"...","quote":"...","severity":"yüksək"}]}`,
      messages: [{ role: 'user', text: `DƏRMAN: ${p.input} (${p.ingredients.join(', ')})\n\nPASİYENT:\n${patientText}\n\nRƏSMİ TƏLİMAT:\n${labelText}` }],
    }).catch((e) => { console.warn('rx: müqayisə alınmadı', e.message.slice(0, 60)); return null })

    const full = found.flatMap((l) => l.sections.map((s) => ({ ...s, label: l })))
    const reminders = []
    // Yarımçıq yoxlama heç vaxt "uyğunsuzluq tapılmadı" kimi görünməməlidir
    const noLabel = p.ingredients.filter((g) => !labels[g])
    let incomplete = !Array.isArray(out?.reminders) ? 'Müqayisə aparılmadı (AI cavab vermədi).' : noLabel.length ? `Bu maddənin təlimatı tapılmadı: ${noLabel.join(', ')}.` : null
    for (const r of Array.isArray(out?.reminders) ? out.reminders : []) {
      let hit = null
      for (const s of full) { const span = verifyQuote(s.text, String(r.quote || '')); if (span) { hit = { span, s }; break } }
      if (!hit) { incomplete ??= 'AI-ın bir xatırlatması təlimatdakı sitatla təsdiqlənmədi və göstərilmir.'; continue } // sitat təlimatda yoxdursa — xatırlatma atılır
      const h = H.find((x) => x.id === r.historyRef)
      reminders.push({
        severity: r.severity === 'yüksək' ? 'yüksək' : 'orta',
        organ: String(r.organ || ''), text: String(r.text || ''), check: String(r.check || ''),
        history: h ? `${h.date} — ${h.text}` : String(r.historyRef || ''),
        quote: hit.span, section: hit.s.name, sectionText: hit.s.text, url: hit.s.label.url,
      })
    }
    results.push({
      drug: p.input, ingredients: p.ingredients, cls: p.cls, verified: true, incomplete, reminders,
      sources: found.map((l) => ({ name: `FDA təlimatı: ${l.brand || l.generic}`, url: l.url })),
    })
  }
  return { results, checkedAt: new Date().toISOString() }
}
