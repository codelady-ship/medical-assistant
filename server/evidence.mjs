// Sübut mühərriki: suallar → ≥30 elmi məqalə (Europe PMC: PubMed + PMC) → HƏRFİ sitatlar (server yoxlayır) → istinadlı nəticə.
// Prinsip: AI fakt uydurmur. Hər fikir məqalədə sözbəsöz mövcud olan cümləyə bağlanır; tapılmayan sitat atılır.
import { gemini } from './gemini.mjs'

const EPMC = 'https://www.ebi.ac.uk/europepmc/webservices/rest/search'
const MIN_ARTICLES = 30
const MAX_ARTICLES = 40

/* ---------- 1. Dəqiqləşdirici suallar ---------- */

export async function questions({ problem, context = '' }) {
  const out = await gemini({ fast: true,
    json: true,
    system: `Sən klinik anamnez toplayan köməkçisən. Heç bir tibbi fikir, diaqnoz və ya fakt demə.
Vəzifən: elmi ədəbiyyatda DƏQİQ axtarış aparmaq üçün çatışmayan məlumatı müəyyən etmək və 4–7 qısa sual vermək.
Yaş həmişə ilk sual olsun (körpə, uşaq, yeniyetmə, böyük, yaşlı — tövsiyələr yaşa görə fərqlənir; yaş artıq məlumdursa soruşma). Sonra cins/hamiləlik/əmizdirmə, müddət, şiddət, əsas xroniki xəstəliklər, dərmanlar, təhlükə əlamətləri kimi axtarışı dəyişən şeyləri soruş.
Mümkün olduqda 2–5 hazır cavab variantı ver. Azərbaycan dilində. JSON:
{"questions":[{"id":"q1","text":"...","options":["...","..."]}]}`,
    messages: [{ role: 'user', text: `Problem/simptomlar: ${problem}\nƏlavə məlumat: ${context || '—'}` }],
  })
  const qs = Array.isArray(out.questions) ? out.questions.slice(0, 7) : []
  return { questions: qs.map((q, i) => ({ id: String(q.id || 'q' + (i + 1)), text: String(q.text || ''), options: Array.isArray(q.options) ? q.options.map(String).slice(0, 5) : [] })).filter((q) => q.text) }
}

/* ---------- 1b. Şəkil: yalnız GÖRÜNƏNİ təsvir et ---------- */

/** PDF (analiz cavabı, epikriz): dəyərləri SÖZBƏSÖZ çıxar — istifadəçi təsdiqləyir */
export async function extractDocument({ data }) {
  const out = await gemini({
    json: true,
    system: `Tibbi sənəddən (laborator analiz, epikriz) məlumatı SÖZBƏSÖZ köçür. Heç nə təxmin etmə, şərh etmə, diaqnoz qoyma.
Hər göstərici üçün: ad, nəticə, vahid, referens intervalı (sənəddə necə yazılıbsa), tarix. Oxunmayan yeri "oxunmur" yaz.
Sənəddə açıq göstərilən laboratoriya və ya klinikanın adını "source" sahəsində olduğu kimi köçür. Ad görünmürsə, bu sahəni boş saxla.
Ad, soyad, FİN, ünvan kimi şəxsi məlumatları ÇIXARMA.
JSON: {"date":"...","source":"...","items":[{"name":"Hemoqlobin","value":"112","unit":"g/L","ref":"120-150"}],"notes":["sənəddəki həkim qeydi, sözbəsöz"]}`,
    messages: [{ role: 'user', text: 'Bu sənəddəki göstəriciləri çıxar.', image: { mime: 'application/pdf', data } }],
  })
  return {
    date: String(out.date || ''),
    source: typeof out.source === 'string' ? out.source.trim() : '',
    items: (Array.isArray(out.items) ? out.items : []).slice(0, 80).map((x) => ({ name: String(x?.name ?? ''), value: String(x?.value ?? ''), unit: String(x?.unit ?? ''), ref: String(x?.ref ?? '') })),
    notes: (Array.isArray(out.notes) ? out.notes : []).map(String).slice(0, 10),
  }
}

export async function describeImage({ data, mime }) {
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(mime)) throw new Error('Yalnız PNG/JPG/WEBP')
  const out = await gemini({
    json: true,
    system: `Sən tibbi şəkli TƏSVİR edən köməkçisən, diaqnoz qoymursan.
Yalnız görünən əlamətləri neytral təsvir et: elementin tipi (məs. papula, pustula, qızartı, ləkə, qabıq), rəng, ölçü təxmini, sayı, yerləşmə və paylanma, simmetriya.
Xəstəlik adı, səbəb və ya müalicə YAZMA. Şəkil keyfiyyəti zəifdirsə, bunu de. Üz tanınırsa, şəxsi xüsusiyyətləri (kim olduğu, yaş təxmini) təsvir etmə.
Azərbaycan dilində. JSON: {"observations":["..."],"location":"...","qualityOk":true,"note":"..."}`,
    messages: [{ role: 'user', text: 'Bu şəkildə görünən dəri dəyişikliklərini təsvir et.', image: { mime, data } }],
  })
  return {
    observations: (Array.isArray(out.observations) ? out.observations : []).map(String).slice(0, 8),
    location: String(out.location || ''),
    qualityOk: out.qualityOk !== false,
    note: String(out.note || ''),
  }
}

/* ---------- 2. Ədəbiyyat axtarışı ---------- */

const LEVELS = [
  [/practice guideline|^guideline$|consensus/i, 1, 'Klinik təlimat'],
  [/meta-analysis/i, 2, 'Meta-analiz'],
  [/systematic review/i, 3, 'Sistematik icmal'],
  [/randomized controlled trial|clinical trial, phase iii/i, 4, 'Randomizə klinik sınaq'],
  [/clinical trial/i, 5, 'Klinik sınaq'],
  [/^review$/i, 6, 'İcmal'],
  [/observational|cohort|case-control|comparative study|multicenter/i, 7, 'Müşahidə tədqiqatı'],
]
function level(pubTypes) {
  let best = [8, 'Tədqiqat məqaləsi']
  for (const t of pubTypes) for (const [re, rank, name] of LEVELS) if (re.test(t) && rank < best[0]) best = [rank, name]
  return { levelRank: best[0], level: best[1] }
}

const clean = (s = '') => s.replace(/<[^>]+>/g, ' ').replace(/[\u2018\u2019]/g, "'").replace(/[\u201C\u201D]/g, '"')
  .replace(/[\u2013\u2014]/g, '-').replace(/\s+/g, ' ').trim()

async function epmc(query, pageSize) {
  const url = `${EPMC}?format=json&resultType=core&pageSize=${pageSize}&query=${encodeURIComponent(query)}`
  const res = await fetch(url, { signal: AbortSignal.timeout(30_000) })
  if (!res.ok) throw new Error(`Europe PMC ${res.status}`)
  const j = await res.json()
  return { hits: j.hitCount || 0, items: j.resultList?.result || [] }
}

function toArticle(r) {
  const pubTypes = r.pubTypeList?.pubType || []
  return {
    id: `${r.source}:${r.id}`,
    pmid: r.pmid || null,
    pmcid: r.pmcid || null,
    doi: r.doi || null,
    title: clean(r.title),
    journal: r.journalInfo?.journal?.title || r.bookOrReportDetails?.publisher || '',
    year: Number(r.pubYear) || null,
    authors: clean(r.authorString || '').split(', ').slice(0, 3).join(', ') + ((r.authorString || '').split(',').length > 3 ? ' et al.' : ''),
    openAccess: r.isOpenAccess === 'Y',
    citedBy: r.citedByCount || 0,
    pubTypes,
    ...level(pubTypes),
    abstract: clean(r.abstractText),
  }
}

async function search(query, keyTerms) {
  const base = `(${query}) AND HAS_ABSTRACT:y AND LANG:eng AND NOT PUB_TYPE:"Retracted Publication"`
  const strong = `${base} AND (PUB_TYPE:"Practice Guideline" OR PUB_TYPE:"Guideline" OR PUB_TYPE:"Meta-Analysis" OR PUB_TYPE:"Systematic Review" OR PUB_TYPE:"Randomized Controlled Trial" OR PUB_TYPE:"Review")`
  const [a, b] = await Promise.all([epmc(strong, 30), epmc(base, 40)])
  const seen = new Map()
  for (const r of [...a.items, ...b.items]) if (r.abstractText && !seen.has(r.id)) seen.set(r.id, toArticle(r))
  let hits = b.hits
  // Az nəticə — açar sözlərlə genişləndir
  if (seen.size < MIN_ARTICLES && keyTerms.length >= 2) {
    const wide = await epmc(`(${keyTerms.slice(0, 3).map((t) => `"${t}"`).join(' AND ')}) AND HAS_ABSTRACT:y AND LANG:eng`, 40)
    hits = Math.max(hits, wide.hits)
    for (const r of wide.items) if (r.abstractText && !seen.has(r.id)) seen.set(r.id, toArticle(r))
  }
  const list = [...seen.values()].filter((x) => x.abstract.length > 200)
    .sort((x, y) => x.levelRank - y.levelRank || (y.year || 0) - (x.year || 0))
    .slice(0, MAX_ARTICLES)
  return { hits, list }
}

/* ---------- 3. Hərfi sitatların çıxarılması və YOXLANMASI ---------- */

const norm = (s) => clean(s).toLowerCase()

/** Sitat abstraktda sözbəsöz varmı? Varsa abstraktdakı orijinal hissəni qaytarır (markerlə göstərmək üçün). */
export function verifyQuote(abstract, quote) {
  const q = clean(quote).replace(/^["'.\s]+|["'\s]+$/g, '')
  if (q.length < 25) return null
  const i = norm(abstract).indexOf(q.toLowerCase())
  return i === -1 ? null : abstract.slice(i, i + q.length)
}

async function extractBatch(clinical, batch) {
  const out = await gemini({
    json: true,
    system: `Sən sübut əsaslı tibb üzrə ədəbiyyat analitikisən. Sənə klinik sual və nömrələnmiş məqalə abstraktları verilir.
Hər məqalə üçün:
- "relevant": bu klinik suala birbaşa aiddirmi (true/false)
- "quotes": abstraktdan 1–2 cümləni HƏRFİ, SÖZBƏSÖZ kopyala (dəyişmə, qısaltma, tərcümə etmə). Bu cümlələr fikrin əsasıdır. Aid deyilsə boş massiv.
- "finding": həmin sitatlara əsasən 1 cümləlik nəticə, Azərbaycan dilində. Sitatda olmayan heç nə əlavə etmə.
Yalnız verilən mətnə əsaslan. JSON: {"items":[{"n":1,"relevant":true,"quotes":["..."],"finding":"..."}]}`,
    messages: [{ role: 'user', text: `KLİNİK SUAL:\n${clinical}\n\nMƏQALƏLƏR:\n` + batch.map((a) => `[${a.n}] ${a.title}\n${a.abstract}`).join('\n\n') }],
  })
  return Array.isArray(out.items) ? out.items : []
}

/** Uğursuz tapşırığın yeri null qalır: "oxundu, sübut yoxdur" ilə "oxuna bilmədi" qarışmasın. Hamısı uğursuzdursa, xəta verir. */
async function pool(tasks, limit) {
  const results = []
  let failed
  let i = 0
  await Promise.all(Array.from({ length: limit }, async () => {
    while (i < tasks.length) { const k = i++; results[k] = await tasks[k]().catch((e) => { console.warn('batch xətası', e.message); failed = e; return null }) }
  }))
  if (failed && results.every((r) => r === null)) throw failed
  return results
}

/* ---------- 4. İstinadlı nəticə ---------- */

/** Model bəzən mətn əvəzinə obyekt və ya massiv qaytarır: içindəki mətn götürülür ("[object Object]" və null xətası olmasın). */
function textOf(v, depth = 0) {
  if (typeof v === 'string') return v.trim()
  if (!v || typeof v !== 'object' || depth > 3) return ''
  if (Array.isArray(v)) return v.map((x) => textOf(x, depth + 1)).filter(Boolean).join('; ')
  for (const k of ['text', 'question', 'gap', 'az']) { const t = textOf(v[k], depth + 1); if (t) return t }
  return Object.entries(v).filter(([k]) => !/^(id|n|i|refs?|type|category)$/i.test(k)).map(([, x]) => textOf(x, depth + 1)).find(Boolean) || ''
}

async function synthesize(clinical, evidence) {
  const out = await gemini({
    json: true,
    system: `Sən həkimə klinik qərar dəstəyi hesabatı yazırsan. YALNIZ verilən nömrələnmiş sübutlardan (hərfi sitatlardan) istifadə et.
Qaydalar:
- Hər cümlənin "refs" massivində ən azı bir sübut nömrəsi olmalıdır. Sübutla dəstəklənməyən cümlə YAZMA.
- Sübutlar başqa yaş qrupuna (məs. böyüklərə, amma xəstə uşaqdır) aiddirsə, bunu açıq qeyd et.
- Diaqnoz qoyma, dərman dozası yazma. "nəzərə alına bilər", "tövsiyə olunur (mənbə)" kimi ehtiyatlı dil.
- Sübutlar ziddiyyətlidirsə, bunu açıq yaz.
- "gaps": sübutların cavab vermədiyi vacib suallar (istinadsız ola bilər).
Azərbaycan dilində. JSON:
{"summary":[{"text":"...","refs":[1,4]}],"causes":[{"category":"psixoloji","text":"...","refs":[5],"checks":"həkimin nəzərdən keçirə biləcəyi müayinə/mütəxəssis (sübuta əsasən)"}],"considerations":[{"text":"...","refs":[2]}],"redFlags":[{"text":"...","refs":[3]}],"gaps":["..."]}
"causes": yalnız sual səbəb/etiologiya haqqındadırsa doldur. category bunlardan biri: psixoloji, dermatoloji, allergik, endokrin, infeksion, dərman/qida, digər. Hər biri ən azı bir sübut nömrəsi ilə.`,
    messages: [{ role: 'user', text: `KLİNİK SUAL:\n${clinical}\n\nSÜBUTLAR:\n` + evidence.map((a) => `[${a.n}] (${a.level}, ${a.year}) ${a.finding}\nSitat: "${a.quotes.join('" / "')}"`).join('\n\n') }],
  })
  const valid = new Set(evidence.map((a) => a.n))
  const keep = (arr) => (Array.isArray(arr) ? arr : [])
    .map((x) => ({ text: textOf(x?.text), refs: (Array.isArray(x?.refs) ? x.refs : []).map(Number).filter((n) => valid.has(n)) }))
    .filter((x) => x.text && x.refs.length > 0) // istinadsız iddia atılır
  const causes = (Array.isArray(out.causes) ? out.causes : [])
    .map((c) => ({ category: textOf(c?.category) || 'digər', checks: textOf(c?.checks), text: textOf(c?.text), refs: (Array.isArray(c?.refs) ? c.refs : []).map(Number).filter((n) => valid.has(n)) }))
    .filter((c) => c.text && c.refs.length > 0)
  return { summary: keep(out.summary), causes, considerations: keep(out.considerations), redFlags: keep(out.redFlags), gaps: (Array.isArray(out.gaps) ? out.gaps : []).map((g) => textOf(g)).filter(Boolean).slice(0, 6) }
}

/* ---------- Əsas axın ---------- */

export async function analyze({ problem, context = '', answers = [] }) {
  const clinical = [`Problem: ${problem}`, context && `Məlumat: ${context}`, ...answers.filter((a) => a.answer).map((a) => `${a.question} — ${a.answer}`)].filter(Boolean).join('\n')

  const plan = await gemini({
    json: true,
    system: `Klinik sualı Europe PMC/PubMed axtarışı üçün İNGİLİSCƏ sorğuya çevir. Sinonimləri OR ilə, əsas anlayışları AND ilə birləşdir, dırnaq işarələrindən istifadə et. Çox dar etmə.
Yaş qrupunu MÜTLƏQ nəzərə al: körpə/uşaq üçün (infant OR child OR pediatric), yeniyetmə üçün (adolescent), yaşlı üçün ("older adults" OR elderly OR geriatric), hamiləlik üçün (pregnancy OR pregnant) — bunu AND ilə əlavə et.
Sual SƏBƏB haqqındadırsa (məs. səpki stressdən, hormonal, yoxsa allergikdir?), sorğuya müxtəlif etioloji istiqamətləri OR ilə daxil et (stress/psychological, endocrine/hormonal, allergic/dermatitis və s.).
JSON: {"query":"(\\"postpartum depression\\" OR \\"postnatal depression\\") AND (screening OR detection)","keyTerms":["postpartum depression","screening"],"questionEn":"..."}`,
    messages: [{ role: 'user', text: clinical }],
  })
  const query = String(plan.query || problem).slice(0, 500)
  const keyTerms = Array.isArray(plan.keyTerms) ? plan.keyTerms.map(String) : []

  const { hits, list } = await search(query, keyTerms)
  list.forEach((a, i) => { a.n = i + 1; a.quotes = []; a.finding = ''; a.relevant = false })

  const batches = []
  for (let i = 0; i < list.length; i += 10) batches.push(list.slice(i, i + 10))
  const read = await pool(batches.map((b) => () => extractBatch(clinical, b)), 4)
  const results = read.flat().filter(Boolean)
  batches.forEach((b, i) => { if (read[i] === null) for (const a of b) a.unread = true })
  const unread = list.filter((a) => a.unread).length

  let rejected = 0
  for (const it of results) {
    const a = list.find((x) => x.n === Number(it?.n))
    if (!a) continue
    a.relevant = !!it.relevant
    a.finding = textOf(it.finding)
    for (const q of Array.isArray(it.quotes) ? it.quotes : []) {
      const span = verifyQuote(a.abstract, String(q))
      if (span) a.quotes.push(span); else rejected++
    }
    if (!a.quotes.length) a.finding = '' // sitatsız nəticə göstərilmir
  }

  const evidence = list.filter((a) => a.relevant && a.quotes.length)
  const synthesis = evidence.length ? await synthesize(clinical, evidence) : { summary: [], causes: [], considerations: [], redFlags: [], gaps: [unread ? 'Məqalələrin bir hissəsi oxuna bilmədi, oxunanlarda sübut tapılmadı — bir az sonra yenidən cəhd edin.' : 'Bu sual üzrə yoxlanılmış sübut tapılmadı — sorğunu dəqiqləşdirin.'] }

  return {
    clinical, query, totalHits: hits,
    incomplete: unread > 0,
    counts: { analyzed: list.length - unread, unread, withEvidence: evidence.length, rejectedQuotes: rejected },
    articles: list.map(({ pubTypes, ...a }) => a),
    synthesis,
    generatedAt: new Date().toISOString(),
  }
}
