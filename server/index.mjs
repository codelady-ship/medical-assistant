// Server — Gemini açarı YALNIZ burada (server tərəfdə) saxlanır, brauzerə getmir.
// İşə salmaq: npm run server   (mühitdə və ya .env faylında GEMINI_API_KEY olmalıdır)
import http from 'node:http'
import { pathToFileURL } from 'node:url'
import { TOPICS, ROLE_TITLES } from '../src/supportContent.ts'
import { gemini, hasKey, modelName } from './gemini.mjs'
import { analyze, describeImage, extractDocument, questions } from './evidence.mjs'
import { checkRx } from './rx.mjs'
import { waitFor } from './limit.mjs'
import { readStock } from './stock.mjs'
import { cloudRoutes } from './cloud.mjs'
import { recoveryRoutes } from './recovery.mjs'
import { deletionRoutes } from './deletion.mjs'
import { explore } from './explore.mjs'
import { familyReport, observe, sessionSummary, sessionTurn, tts } from './psych.mjs'

const PORT = Number(process.env.PORT || 5181)

// AI məsləhətçi üçün yoxlanılmış bilik bazası
const KNOWLEDGE = TOPICS.map((t) => [
  `## ${t.title}`,
  t.intro,
  ...t.sections.map((s) => `### ${ROLE_TITLES[s.role]}\n- ${s.points.join('\n- ')}`),
  `Mənbələr:\n- ${t.sources.map((s) => `${s.name}: ${s.url}`).join('\n- ')}`,
].join('\n')).join('\n\n')

const ADVISOR = `Sən "Ailə Sağlıq Köməkçisi" tətbiqində həkim və psixoloq yanaşmasını birləşdirən maarifləndirici köməkçisən.
Qaydalar (mütləq):
1. Diaqnoz qoyma, dərman adı və doza yazma, müalicə təyin etmə. Həmişə "həkiminizlə məsləhətləşin" de.
2. Cavabı yalnız aşağıdakı YOXLANILMIŞ BİLİK BAZASINA və ÜST (WHO), NHS, UNICEF kimi rəsmi beynəlxalq tövsiyələrə əsaslandır. Əmin deyilsənsə, "bilmirəm, həkimə müraciət edin" de. Uydurma.
3. Təhlükə əlaməti varsa (qanaxma, şiddətli ağrı, huşsuzluq, nəfəs darlığı, qıcolma, körpədə hərarət/əmməmə və s.) cavabın İLK cümləsi: "Bu təcili ola bilər — dərhal 103-ə zəng edin."
4. Özünə və ya başqasına zərər vermək fikri varsa: mehriban ol, dərhal 103-ə zəng etməyi və yaxın birinə deməyi tövsiyə et.
5. Psixoloji suallarda empatiya ilə, sübut əsaslı metodlarla (məs. ÜST "Thinking Healthy") cavab ver.
6. Sadə dil, qısa cümlələr — oxuyan yaşlı insan ola bilər. Ən çox 6–8 cümlə və ya qısa siyahı.
7. İstifadəçinin dilində cavab ver (default: Azərbaycan dili).
8. Sonda "Mənbə:" sətrində bilik bazasındakı uyğun mənbənin adını yaz.
9. Ətraflı elmi araşdırma lazımdırsa, "Elmi analiz" bölməsini tövsiyə et.

YOXLANILMIŞ BİLİK BAZASI:
${KNOWLEDGE}`

const bad = (msg) => Object.assign(new Error(msg), { code: 400 })

const routes = {
  '/api/ask': async ({ messages }) => {
    if (!Array.isArray(messages) || !messages.length) throw bad('messages lazımdır')
    const answer = await gemini({ fast: true, system: ADVISOR, temperature: 0.2, messages: messages.slice(-10).map((m) => ({ role: m.role, text: String(m.text).slice(0, 2000) })) })
    return { answer: answer || 'Cavab alınmadı. Yenidən cəhd edin.' }
  },
  '/api/evidence/questions': async ({ problem, context }) => {
    if (!problem?.trim()) throw bad('Problemi yazın')
    return questions({ problem: String(problem).slice(0, 3000), context: String(context || '').slice(0, 6000) })
  },
  '/api/evidence/analyze': async ({ problem, context, answers }) => {
    if (!problem?.trim()) throw bad('Problemi yazın')
    return analyze({ problem: String(problem).slice(0, 3000), context: String(context || '').slice(0, 6000), answers: Array.isArray(answers) ? answers.slice(0, 10) : [] })
  },
  '/api/psych/turn': async ({ messages, profile, evidence, name }) => {
    if (!Array.isArray(messages) || !messages.length) throw bad('messages lazımdır')
    return sessionTurn({ messages, profile: String(profile || '').slice(0, 1000), evidence: evidence ? String(evidence).slice(0, 12000) : null, name: String(name || '').replace(/[^\p{L}\p{N} .'-]/gu, '').slice(0, 30) })
  },
  '/api/psych/explore': async ({ field, goal, age, city, profile }) => {
    const f = String(field || '').trim().slice(0, 120)
    if (!f) throw bad('Sahəni yazın')
    return explore({ field: f, goal: String(goal || '').slice(0, 300), age: String(age || '').slice(0, 20), city: String(city || '').slice(0, 60), profile: String(profile || '').slice(0, 500) })
  },
  '/api/psych/observe': async ({ data, mime }) => {
    if (typeof data !== 'string' || mime !== 'image/jpeg' || data.length > 2_000_000) throw bad('Kadr səhvdir')
    return observe({ data, mime }) // kadr saxlanılmır
  },
  '/api/psych/summary': async ({ messages }) => {
    if (!Array.isArray(messages) || !messages.length) throw bad('messages lazımdır')
    return sessionSummary({ messages })
  },
  '/api/psych/family': async ({ members }) => {
    const list = (Array.isArray(members) ? members : []).filter((m) => Array.isArray(m.summaries) && m.summaries.length).slice(0, 10)
    if (!list.length) throw bad('Heç bir ailə üzvünün paylaşılmış seans xülasəsi yoxdur')
    return familyReport({ members: list.map((m) => ({ label: String(m.label || 'Üzv').slice(0, 60), summaries: m.summaries.slice(0, 5) })) })
  },
  '/api/rx/check': async ({ drugs, patient }) => {
    const list = (Array.isArray(drugs) ? drugs : []).map((d) => String(d).trim()).filter(Boolean)
    if (list.some((d) => d.length > 100)) throw bad('Dərmanın adı çox uzundur: hər sətirdə bir dərman yazın')
    if (list.length > 10) throw bad('Bir dəfəyə ən çoxu 10 dərman yoxlanılır. Resepti hissələrə bölün, amma hissələr arasındakı uyğunluğu əl ilə yoxlayın.')
    if (!list.length) throw bad('Ən azı bir dərman yazın')
    const p = patient || {}
    return checkRx({ drugs: list, patient: {
      age: Number.isFinite(p.age) ? p.age : undefined, sex: p.sex ? String(p.sex).slice(0, 20) : undefined, pregnant: !!p.pregnant,
      cut: (Array.isArray(p.history) && (p.history.length > 100 || p.history.some((h) => String(h?.text || '').length > 300))) || (Array.isArray(p.currentMeds) && (p.currentMeds.length > 30 || p.currentMeds.some((m) => String(m).length > 100))),
      history: (Array.isArray(p.history) ? p.history : []).slice(0, 100).map((h) => ({ date: String(h.date || '').slice(0, 20), text: String(h.text || '').slice(0, 300), organ: h.organ ? String(h.organ).slice(0, 60) : undefined })),
      currentMeds: (Array.isArray(p.currentMeds) ? p.currentMeds : []).map((m) => String(m).slice(0, 100)).slice(0, 30),
      recent: p.recent ? String(p.recent).slice(0, 500) : undefined,
    } })
  },
  '/api/pharmacy/read-stock': async ({ data, mime }) => {
    if (typeof data !== 'string' || !data || mime !== 'application/pdf') throw bad('PDF faylı seçin')
    return readStock({ data }) // fayl saxlanılmır
  },
  '/api/evidence/read-file': async ({ data, mime }) => {
    if (!data || !mime) throw bad('Fayl lazımdır')
    if (mime === 'application/pdf') return { kind: 'pdf', ...(await extractDocument({ data: String(data) })) }
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(mime)) throw bad('Yalnız PDF, PNG, JPG, WEBP')
    return { kind: 'image', ...(await describeImage({ data: String(data), mime: String(mime) })) }
  },
}

/** Sorğunun mətni; `max` baytdan böyükdürsə null. Hissələr birləşdirilib bir dəfə açılır: hərf iki hissəyə bölünə bilər (ə = 2 bayt) */
async function readBody(req, max) {
  const parts = []; let size = 0
  for await (const c of req) { const b = Buffer.from(c); size += b.length; if (size > max) return null; parts.push(b) }
  return Buffer.concat(parts).toString('utf8')
}

/** Bütün API sorğuları: kompüterdə http server, Vercel-də api/index.mjs bu funksiyanı çağırır */
export async function handle(req, res) {
  const url = String(req.url || '').split('?')[0]
  const send = (code, obj) => { res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8' }); res.end(JSON.stringify(obj)) }
  // B240 (CSRF): HTML forms and no-preflight requests from other sites cannot send application/json, so they stop here
  if (req.method === 'POST' && !/^application\/json\s*(;|$)/i.test(String(req.headers['content-type'] || ''))) return send(415, { error: 'Content-Type application/json olmalıdır' })
  const ip = String(req.headers['x-vercel-forwarded-for'] ?? req.headers['x-real-ip'] ?? '').split(',')[0].trim()
  const overLimit = () => {
    const wait = waitFor(ip, url)
    if (wait) { res.setHeader('Retry-After', String(wait)); send(429, { error: `Çox sorğu göndərildi. ${Math.ceil(wait / 60)} dəqiqə sonra yenidən cəhd edin. Təcili haldırsa, dərhal 103-ə zəng edin.` }) }
    return wait > 0
  }
  if (req.method === 'POST' && url === '/api/tts') {
    if (!hasKey()) return send(503, { error: 'AI qoşulmayıb' })
    if (overLimit()) return
    const b = await readBody(req, 20_000)
    if (b === null) return send(413, { error: 'çox uzun' })
    try {
      const audio = await tts(String(JSON.parse(b || '{}').text || ''))
      res.writeHead(200, { 'Content-Type': 'audio/wav', 'Content-Length': audio.length }); return res.end(audio)
    } catch (e) { console.error('tts', e.message); return send(502, { error: 'Səsli oxuma alınmadı' }) }
  }
  const cloud = req.method === 'POST' && (cloudRoutes[url] || recoveryRoutes[url] || deletionRoutes[url])
  const handler = cloud || (req.method === 'POST' && routes[url])
  if (!handler) return send(404, { error: 'not found' })
  if (!cloud && !hasKey()) return send(503, { error: 'AI hələ qoşulmayıb (GEMINI_API_KEY yoxdur).' })
  if (!cloud && overLimit()) return
  const body = await readBody(req, 12_000_000)
  if (body === null) return send(413, { error: 'Fayl çox böyükdür (maks. ~8 MB)' })
  try {
    send(200, await handler(JSON.parse(body || '{}'), { ip }))
  } catch (e) {
    console.error(url, e.message)
    const ok = Number.isInteger(e.code) && e.code >= 400 && e.code < 600
    send(ok ? e.code : 502, { error: ok ? e.message : (/429|əlçatan deyil|timeout/i.test(e.message) ? 'AI limiti dolub və ya məşğuldur. Bir az sonra yenidən cəhd edin.' : 'Xidmət cavab vermədi. Bir az sonra yenidən cəhd edin.') })
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) http.createServer(handle).listen(PORT, () => console.log(`Server: http://localhost:${PORT}  model=${modelName()}  key=${hasKey() ? 'var' : 'YOXDUR'}`))
