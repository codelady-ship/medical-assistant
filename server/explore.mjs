// Koç / karyera araşdırması: sahə üzrə REAL mənbələr. Uydurma link yoxdur:
//  • kitablar — Open Library kataloqu (yalnız pulsuz/qanuni oxunan nüsxələr)
//  • təcrübə, könüllülük, açıq qapı, pulsuz kurslar — Gemini + Google Search (grounding) ilə tapılmış real səhifələr, link yoxlanılır
//  • YouTube / Google — hazır axtarış linkləri (nəticəni istifadəçi özü görür)
import { gemini } from './gemini.mjs'

const KEY = process.env.GEMINI_API_KEY
const MODELS = [process.env.GEMINI_MODEL || 'gemini-flash-latest', 'gemini-3.5-flash', 'gemini-flash-lite-latest']
const UA = { 'User-Agent': 'medasist-prototype/0.1 (educational)' }

async function grounded(prompt) {
  let last
  for (const model of MODELS) {
    try {
      const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': KEY }, signal: AbortSignal.timeout(60_000),
        body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: prompt }] }], tools: [{ google_search: {} }], generationConfig: { temperature: 0.2 } }),
      })
      if (!r.ok) { last = `${model} ${r.status}`; continue }
      const c = (await r.json()).candidates?.[0]
      return {
        text: (c?.content?.parts ?? []).map((p) => p.text || '').join(''),
        sources: (c?.groundingMetadata?.groundingChunks ?? []).map((g) => g.web).filter(Boolean).map((w) => ({ title: w.title || '', uri: w.uri })),
      }
    } catch (e) { last = `${model} ${e.message}` }
  }
  throw new Error(`Axtarış alınmadı (${last})`)
}

/** Yönləndirmə linkini həll edir və səhifənin mövcud olduğunu yoxlayır */
async function resolve(uri) {
  try {
    let url = uri
    for (let i = 0; i < 4; i++) {
      const r = await fetch(url, { redirect: 'manual', headers: UA, signal: AbortSignal.timeout(8000) })
      const loc = r.headers.get('location')
      if (r.status >= 300 && r.status < 400 && loc) { url = new URL(loc, url).href; continue }
      return r.status < 400 || r.status === 403 ? url : null // 403: bəzi saytlar botu bloklayır, amma səhifə var
    }
    return url
  } catch { return null }
}

async function books(query, keywords) {
  const u = `https://openlibrary.org/search.json?q=${encodeURIComponent(query)}&fields=key,title,author_name,first_publish_year,ebook_access,language,subject&limit=25`
  const r = await fetch(u, { headers: UA, signal: AbortSignal.timeout(15000) }).catch(() => null)
  if (!r?.ok) return []
  const d = await r.json()
  // yalnız sahəyə aid kitablar: başlıqda və ya mövzularda açar söz olmalıdır
  const rel = (b) => { const t = `${b.title} ${(b.subject ?? []).join(' ')}`.toLowerCase(); return keywords.some((k) => t.includes(k)) }
  return (d.docs ?? []).filter((b) => (b.ebook_access === 'public' || b.ebook_access === 'borrowable') && rel(b))
    .map((b) => ({ title: b.title, author: (b.author_name ?? []).slice(0, 2).join(', '), year: b.first_publish_year ?? null,
      access: b.ebook_access === 'public' ? 'pulsuz oxu' : 'pulsuz borc al (Open Library hesabı)', url: `https://openlibrary.org${b.key}` }))
}

export async function explore({ field, goal = '', age = '', city = '', profile = '' }) {
  const plan = await gemini({
    json: true,
    temperature: 0.3,
    system: `Sən fərdi koç və karyera məsləhətçisisən. İnsan bir sahəni (ixtisas, peşə və ya biznes) araşdırmaq istəyir.
Ümumi sözlər yazma — onun dediyi sahəyə və məqsədə konkret uyğunlaşdır.
1) "mustKnow": bu sahədə işləmək/biznes qurmaq üçün bilməli olduğu 5–7 konkret mövzu (bacarıq, anlayış, real gündəlik iş).
2) "weekPlan": 7 günlük "özünü o peşədə sına" planı — hər gün 1 konkret, evdən və ya şəhərdə edilə bilən tapşırıq (məs. həmin sahədə işləyən birinə 3 sual vermək, real kiçik layihə, bir günlük iş simulyasiyası); 7-ci gün — nəticəni yazmaq üçün özünə suallar.
3a) "keywords": sahənin 3–6 İNGİLİSCƏ açar termini, kiçik hərflə (məs. "graphic design", "typography", "logo") — kitabların uyğunluğunu yoxlamaq üçün.
3) "bookQueries": Open Library-də axtarmaq üçün 4 qısa İNGİLİSCƏ axtarış ifadəsi (klassik və etibarlı kitablar üçün, məs. "introduction to graphic design", "small business management").
4) "youtube": 4 YouTube axtarış ifadəsi (peşəkar mənbələrə yönəlik: universitet mühazirəsi, "a day in the life of", peşəkar assosiasiya; YouTuber şousu yox).
5) "google": 3 Google axtarış ifadəsi (Azərbaycan dilində və ya ingiliscə; təcrübə/staj/könüllülük üçün).
6) "reflect": oxuyub-baxdıqdan sonra özünə veriləcək 3 sual.
Azərbaycan dilində (axtarış ifadələri istisna). JSON: {"fieldEn":"...","keywords":["..."],"mustKnow":["..."],"weekPlan":[{"day":1,"task":"..."}],"bookQueries":["..."],"youtube":["..."],"google":["..."],"reflect":["..."]}`,
    messages: [{ role: 'user', text: `Sahə: ${field}\nMəqsəd: ${goal}\nYaş: ${age}\nŞəhər: ${city}\nHaqqında: ${profile}` }],
  })
  const fieldEn = String(plan.fieldEn || field)
  const keywords = [...(plan.keywords ?? []), fieldEn].map((k) => String(k).toLowerCase().trim()).filter((k) => k.length > 2)

  const [bookLists, web] = await Promise.all([
    Promise.all((plan.bookQueries ?? []).slice(0, 4).map((q) => books(String(q), keywords))),
    grounded(`Find REAL, currently relevant opportunities for a ${age || 'young'} person in ${city || 'Baku'}, Azerbaijan who wants to try the field "${fieldEn}" for about one week before deciding:
job shadowing, short internships, volunteering, university open days, summer schools, bootcamps, and free online courses from universities or recognised institutions (e.g. MIT OpenCourseWare, Coursera audit, Khan Academy, edX).
Prefer official organisation pages. Briefly list each with what it offers.`).catch(() => ({ text: '', sources: [], failed: true })),
  ])

  const seen = new Set()
  const bookOut = bookLists.flat().filter((b) => !seen.has(b.url) && seen.add(b.url)).slice(0, 8)
  const opp = []
  const seenUrl = new Set()
  for (const s of web.sources.slice(0, 10)) {
    const url = await resolve(s.uri)
    if (!url || seenUrl.has(url)) continue
    seenUrl.add(url)
    opp.push({ title: s.title, url, domain: new URL(url).hostname.replace(/^www\./, '') })
  }

  const yt = (q) => ({ label: q, url: `https://www.youtube.com/results?search_query=${encodeURIComponent(q)}` })
  const gg = (q) => ({ label: q, url: `https://www.google.com/search?q=${encodeURIComponent(q)}` })
  return {
    field: String(field),
    mustKnow: (plan.mustKnow ?? []).map(String).slice(0, 7),
    weekPlan: (plan.weekPlan ?? []).map((d, i) => ({ day: Number(d.day) || i + 1, task: String(d.task || '') })).slice(0, 7),
    books: bookOut,
    opportunities: opp,
    opportunitiesNote: web.text.slice(0, 1500),
    searchFailed: !!web.failed,
    youtube: (plan.youtube ?? []).map(String).slice(0, 4).map(yt),
    google: (plan.google ?? []).map(String).slice(0, 3).map(gg),
    reflect: (plan.reflect ?? []).map(String).slice(0, 3),
  }
}
