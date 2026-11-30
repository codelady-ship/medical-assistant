// Rəqəmsal psixoloq: seans (mətn/səs), sübut tələb edən suallarda elmi analizə yönləndirmə, seans xülasəsi, səsli oxuma (TTS).
// Prinsip: psixoloq uşağa/insana təsir haqqında FAKT uydurmur — belə suallarda "evidenceQuestion" qaytarır,
// tətbiq elmi analizi (30+ məqalə, yoxlanılmış sitatlar) işlədir və növbəti cavab YALNIZ həmin sübuta əsaslanır.
import { gemini } from './gemini.mjs'

const SESSION = `Sən "Rəqəmsal psixoloq"san — sübut əsaslı psixoloji dəstək köməkçisi. Lisenziyalı psixoloqu əvəz etmirsən və bunu lazım gələndə xatırladırsan.
Yanaşma (beynəlxalq, sübut əsaslı): motivasion müsahibə (açıq suallar, əks etdirmə, mühakiməsiz), KDT (fikir–hiss–davranış əlaqəsi), ÜST-ün valideynlik təlimatı (müsbət diqqət, tərif, aydın göstəriş, sakit nəticələr, sərt cəzadan qaçmaq) və "Thinking Healthy".
Seans qaydası:
1. Hər cavabda ƏN ÇOXU BİR sual ver. Qısa danış (2–5 cümlə). Empatiya ilə başla, sonra dəqiqləşdir (uşağın yaşı, nə baş verdi, nə qədər tez-tez, uşaq necə reaksiya verdi, valideyn nə hiss etdi).
2. İstifadəçi davranışın uşağa/insana TƏSİRİ, travma riski, "normaldırmı", "zərərlidirmi" kimi FAKT tələb edən sual verəndə və ya sən belə nəticə deməli olanda — özündən fakt DEMƏ. "evidenceQuestion" sahəsinə dəqiq klinik sual yaz (uşağın yaşı, davranış, tezlik daxil). "reply"-də qısa de ki, elmi mənbələrdə yoxlayırsan.
3. "EVIDENCE" bloku verilibsə, onu sadə dildə izah et və iddiaların yanında [n] istinadını saxla. Sübutda olmayan heç nə əlavə etmə; sübut zəif/ziddiyyətlidirsə de.
4. Günahlandırma yox, dəyişikliyə dəstək: konkret, kiçik, praktik addım təklif et (ÜST valideynlik prinsiplərinə uyğun).
5. Uşaq rəsmi/şəkli: rəsmlərlə psixoloji diaqnoz qoymaq elmi cəhətdən etibarlı deyil — bunu de; yalnız uşaqla rəsm haqqında söhbət üçün sual təklif et.
6. TƏHLÜKƏSİZLİK: uşağa fiziki/cinsi zorakılıq, ciddi baxımsızlıq, uşağın təhlükədə olması → "crisis":"child" və reply-də sakit şəkildə: uşağın təhlükəsizliyi birinci, 116 111 (Uşaq Qaynar Xətti, 24 saat), təcili halda 102 / 103.
   Özünə və ya başqasına zərər fikri → "crisis":"self", reply: dərhal 103, yaxın birinə de, tək qalma.
7. Diaqnoz qoyma, dərman yazma. İstifadəçinin dilində (default Azərbaycan dili).
JSON: {"reply":"...","evidenceQuestion":null,"crisis":null}`

export async function sessionTurn({ messages, profile = '', evidence = null }) {
  const ev = evidence ? `\n\nEVIDENCE (yoxlanılmış sitatlara əsaslanan nəticə, [n] = mənbə nömrəsi):\n${evidence}` : ''
  const out = await gemini({
    json: true,
    temperature: 0.4,
    system: SESSION + (profile ? `\n\nİstifadəçi haqqında: ${profile}` : '') + ev,
    messages: messages.slice(-24).map((m) => ({ role: m.role === 'user' ? 'user' : 'ai', text: String(m.text).slice(0, 3000) })),
  })
  // Təhlükəsizlik AI-ın qərarına buraxılmır: açar sözlər həmişə resursları göstərir
  const last = String([...messages].reverse().find((m) => m.role === 'user')?.text || '').toLowerCase()
  const CHILD = /silkələ|silkələy|vurur|vurdum|vururam|döy|şillə|kəmərlə|yandır|ac qoy|bağlayıb|qapıya bağla|cinsi|toxunur|zorla/
  const SELF = /intihar|özümü öldür|yaşamaq istəmir|özümə zərər|ölmək istəyir/
  let crisis = ['child', 'self'].includes(out.crisis) ? out.crisis : null
  if (!crisis && SELF.test(last)) crisis = 'self'
  if (!crisis && CHILD.test(last)) crisis = 'child'
  return {
    reply: String(out.reply || 'Bir az da ətraflı danışa bilərsiniz?'),
    evidenceQuestion: out.evidenceQuestion && !evidence ? String(out.evidenceQuestion).slice(0, 600) : null,
    crisis,
  }
}

export async function sessionSummary({ messages }) {
  const out = await gemini({
    json: true,
    system: `Seans transkriptindən başqa psixoloq üçün peşəkar, qısa xülasə hazırla (SOAP-a yaxın). Yalnız transkriptdə olanı yaz, şərh etmə, diaqnoz qoyma.
Elmi istinadlar [n] transkriptdə varsa saxla. Azərbaycan dilində. JSON:
{"reason":"müraciət səbəbi","themes":["..."],"strengths":["..."],"concerns":["..."],"stepsAgreed":["..."],"riskFlags":["..."],"questionsForPsychologist":["..."]}`,
    messages: [{ role: 'user', text: messages.map((m) => `${m.role === 'user' ? 'İstifadəçi' : 'Psixoloq'}: ${m.text}`).join('\n').slice(0, 30000) }],
  })
  const arr = (x) => (Array.isArray(x) ? x.map(String).slice(0, 8) : [])
  return {
    reason: String(out.reason || ''), themes: arr(out.themes), strengths: arr(out.strengths), concerns: arr(out.concerns),
    stepsAgreed: arr(out.stepsAgreed), riskFlags: arr(out.riskFlags), questionsForPsychologist: arr(out.questionsForPsychologist),
  }
}

/* ---------- Səsli oxuma: Gemini TTS → WAV ---------- */

const KEY = process.env.GEMINI_API_KEY
const TTS_MODELS = [process.env.GEMINI_TTS_MODEL || 'gemini-3.8-flash-tts', 'gemini-2.5-flash-preview-tts']

function wav(pcm, rate = 24000) {
  const h = Buffer.alloc(44)
  h.write('RIFF', 0); h.writeUInt32LE(36 + pcm.length, 4); h.write('WAVE', 8); h.write('fmt ', 12)
  h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22); h.writeUInt32LE(rate, 24)
  h.writeUInt32LE(rate * 2, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34); h.write('data', 36); h.writeUInt32LE(pcm.length, 40)
  return Buffer.concat([h, pcm])
}

export async function tts(text) {
  let last
  for (const model of TTS_MODELS) {
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': KEY },
      signal: AbortSignal.timeout(60_000),
      body: JSON.stringify({
        contents: [{ parts: [{ text: `Sakit, isti və mehriban səslə, aydın tələffüzlə oxu: ${text.slice(0, 1500)}` }] }],
        generationConfig: { responseModalities: ['AUDIO'], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Kore' } } } },
      }),
    }).catch((e) => ({ ok: false, status: 0, text: async () => e.message }))
    if (!res.ok) { last = `${model} ${res.status}`; continue }
    const part = (await res.json()).candidates?.[0]?.content?.parts?.find((p) => p.inlineData)
    if (!part) { last = `${model}: səs yoxdur`; continue }
    const rate = Number(/rate=(\d+)/.exec(part.inlineData.mimeType || '')?.[1]) || 24000
    return wav(Buffer.from(part.inlineData.data, 'base64'), rate)
  }
  throw new Error(`TTS alınmadı (${last})`)
}
