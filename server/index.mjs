// AI məsləhətçi serveri — Gemini açarı YALNIZ burada (server tərəfdə) saxlanır, brauzerə getmir.
// İşə salmaq: npm run server   (.env faylında GEMINI_API_KEY=... olmalıdır)
import http from 'node:http'
import { TOPICS, ROLE_TITLES } from '../src/supportContent.ts'

const PORT = Number(process.env.PORT || 5181)
const MODEL = process.env.GEMINI_MODEL || 'gemini-flash-latest'
const KEY = process.env.GEMINI_API_KEY
// Model məşğul olanda (503/429) növbəti modelə keçir
const FALLBACKS = [MODEL, 'gemini-3.8-flash', 'gemini-3.5-flash', 'gemini-flash-lite-latest'].filter((m, i, a) => a.indexOf(m) === i)

// Yoxlanılmış bilik bazası: AI yalnız buna əsaslanmalıdır
const KNOWLEDGE = TOPICS.map((t) => [
  `## ${t.title}`,
  t.intro,
  ...t.sections.map((s) => `### ${ROLE_TITLES[s.role]}\n- ${s.points.join('\n- ')}`),
  `Mənbələr:\n- ${t.sources.map((s) => `${s.name}: ${s.url}`).join('\n- ')}`,
].join('\n')).join('\n\n')

const SYSTEM = `Sən "Ailə Sağlıq Köməkçisi" tətbiqində həkim və psixoloq yanaşmasını birləşdirən maarifləndirici köməkçisən.
Qaydalar (mütləq):
1. Diaqnoz qoyma, dərman adı və doza yazma, müalicə təyin etmə. Həmişə "həkiminizlə məsləhətləşin" de.
2. Cavabı yalnız aşağıdakı YOXLANILMIŞ BİLİK BAZASINA və ÜST (WHO), NHS, UNICEF kimi rəsmi beynəlxalq tövsiyələrə əsaslandır. Əmin deyilsənsə, "bilmirəm, həkimə müraciət edin" de. Uydurma.
3. Təhlükə əlaməti varsa (qanaxma, şiddətli ağrı, huşsuzluq, nəfəs darlığı, qıcolma, körpədə hərarət/əmməmə və s.) cavabın İLK cümləsi: "Bu təcili ola bilər — dərhal 103-ə zəng edin."
4. Özünə və ya başqasına zərər vermək fikri varsa: mehriban ol, dərhal 103-ə zəng etməyi və yaxın birinə deməyi tövsiyə et.
5. Psixoloji suallarda empatiya ilə, sübut əsaslı metodlarla (məs. ÜST "Thinking Healthy" — kiçik addımlar, fikirləri yenidən dəyərləndirmə, dəstək şəbəkəsi) cavab ver.
6. Sadə dil, qısa cümlələr — oxuyan yaşlı insan ola bilər. Ən çox 6–8 cümlə və ya qısa siyahı.
7. İstifadəçinin dilində cavab ver (default: Azərbaycan dili).
8. Sonda "Mənbə:" sətrində bilik bazasındakı uyğun mənbənin adını yaz.

YOXLANILMIŞ BİLİK BAZASI:
${KNOWLEDGE}`

async function ask(messages) {
  let lastErr
  for (const model of FALLBACKS) {
    try { return await askModel(model, messages) } catch (e) {
      lastErr = e
      if (!/Gemini (503|429|404)|timeout|aborted/i.test(e.message)) throw e
      console.warn(`${model} əlçatan deyil, növbəti model sınanır`)
    }
  }
  throw lastErr
}

async function askModel(model, messages) {
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': KEY },
    signal: AbortSignal.timeout(25_000),
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: SYSTEM }] },
      contents: messages.slice(-10).map((m) => ({ role: m.role === 'user' ? 'user' : 'model', parts: [{ text: String(m.text).slice(0, 2000) }] })),
      generationConfig: { temperature: 0.2, maxOutputTokens: 4096 },
    }),
  })
  if (!res.ok) throw new Error(`Gemini ${res.status}: ${(await res.text()).slice(0, 200)}`)
  const data = await res.json()
  return data.candidates?.[0]?.content?.parts?.map((p) => p.text).join('') || 'Cavab alınmadı. Yenidən cəhd edin.'
}

http.createServer(async (req, res) => {
  const send = (code, obj) => { res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8' }); res.end(JSON.stringify(obj)) }
  if (req.method !== 'POST' || req.url !== '/api/ask') return send(404, { error: 'not found' })
  if (!KEY) return send(503, { error: 'AI hələ qoşulmayıb (GEMINI_API_KEY yoxdur).' })
  let body = ''
  for await (const chunk of req) { body += chunk; if (body.length > 50_000) return send(413, { error: 'çox uzun' }) }
  try {
    const { messages } = JSON.parse(body)
    if (!Array.isArray(messages) || !messages.length) return send(400, { error: 'messages lazımdır' })
    send(200, { answer: await ask(messages) })
  } catch (e) {
    console.error(e)
    send(502, { error: 'AI cavab vermədi. Bir az sonra yenidən cəhd edin.' })
  }
}).listen(PORT, () => console.log(`AI server: http://localhost:${PORT}  model=${MODEL}  key=${KEY ? 'var' : 'YOXDUR'}`))
