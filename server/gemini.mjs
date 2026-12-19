// Gemini çağırışı — açar yalnız serverdə. Model xəta verəndə və ya gecikəndə növbəti model də başlayır; ilk uğurlu cavab götürülür.
const KEY = process.env.GEMINI_API_KEY
const MODEL = process.env.GEMINI_MODEL || 'gemini-flash-latest'
const LITE = ['gemini-3.5-flash-lite', 'gemini-flash-lite-latest']
const STRONG = [MODEL, 'gemini-3.8-flash', 'gemini-3.5-flash']
const uniq = (a) => [...new Set(a)]
// fast: qısa söhbət cavabları. Qalan işlərdə (dərman, elmi analiz, psixoloq) yüngül model yalnız BÜTÜN güclülər xəta verəndən sonra işə düşür
const FAST_CHAIN = uniq([...LITE, MODEL, 'gemini-3.8-flash']), STRONG_CHAIN = uniq([...STRONG, LITE[1]]) // ən çoxu 4 cəhd: pulsuz limit kiçikdir
const FAST_WAIT = 6_000, STRONG_WAIT = 15_000, TIMEOUT = 60_000

const BLOCKED = /^(SAFETY|PROHIBITED_CONTENT|BLOCKLIST|SPII|IMAGE_SAFETY)$/

export const hasKey = () => !!KEY
export const modelName = () => MODEL

/**
 * @param {{system: string, messages: {role: 'user'|'ai', text: string, image?: {mime: string, data: string}}[], json?: boolean, temperature?: number, fast?: boolean}} o
 */
export function gemini(o) {
  const chain = o.fast ? FAST_CHAIN : STRONG_CHAIN, wait = o.fast ? FAST_WAIT : STRONG_WAIT
  return new Promise((resolve, reject) => {
    const stop = new AbortController()
    let next = 0, running = 0, done = false, timer
    const finish = (fn, v) => { if (done) return; done = true; clearTimeout(timer); fn(v); stop.abort() }
    const mayStart = () => next < chain.length && (o.fast || !running || !LITE.includes(chain[next]))
    const start = () => {
      clearTimeout(timer)
      const model = chain[next++]
      running++
      call(model, o, stop.signal).then((v) => finish(resolve, v), (e) => {
        running--
        if (done) return
        if (e.blocked) return finish(reject, e) // təhlükəsizlik bloku: başqa modeldən cavab "axtarılmır"
        if (/Gemini 400/.test(e.message) && !LITE.includes(model)) next = chain.length // sorğu pozuqdur: yeni model başlamır, işləyənlər gözlənilir
        console.warn(`${model} əlçatan deyil (${e.message.slice(0, 40)}), növbəti model`)
        if (mayStart()) start()
        else if (!running) finish(reject, e) // hələ işləyən model varsa, onun cavabı gözlənilir
      })
      if (mayStart()) timer = setTimeout(() => { if (!mayStart()) return; console.warn(`${model} gecikir, növbəti model də başlayır`); start() }, wait)
    }
    start()
  })
}

async function call(model, { system, messages, json = false, temperature = 0.1 }, stop) {
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': KEY },
    signal: AbortSignal.any([stop, AbortSignal.timeout(TIMEOUT)]),
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: system }] },
      contents: messages.map((m) => ({ role: m.role === 'user' ? 'user' : 'model', parts: [...(m.image ? [{ inlineData: { mimeType: m.image.mime, data: m.image.data } }] : []), { text: m.text }] })),
      generationConfig: { temperature, maxOutputTokens: 8192, ...(json ? { responseMimeType: 'application/json' } : {}) },
    }),
  })
  if (!res.ok) throw new Error(`Gemini ${res.status}: ${(await res.text()).slice(0, 200)}`)
  const data = await res.json()
  const text = data.candidates?.[0]?.content?.parts?.map((p) => p.text).join('') || ''
  const reason = data.promptFeedback?.blockReason || (BLOCKED.test(data.candidates?.[0]?.finishReason) ? data.candidates[0].finishReason : '')
  if (reason) throw Object.assign(new Error('AI bu suala cavab verə bilmir. Təcili vəziyyətdirsə, dərhal 103-ə zəng edin; digər hallarda həkiminizə müraciət edin.'), { blocked: true, code: 422 })
  if (!text.trim()) throw new Error('Gemini boş cavab verdi')
  if (!json) return text
  try { return JSON.parse(text) } catch { throw new Error('Gemini JSON qaytarmadı') }
}
