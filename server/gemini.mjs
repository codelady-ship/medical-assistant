// Gemini çağırışı — açar yalnız serverdə. Model xəta verəndə və ya gecikəndə növbəti model də başlayır; ilk uğurlu cavab götürülür.
const KEY = process.env.GEMINI_API_KEY
const MODEL = process.env.GEMINI_MODEL || 'gemini-flash-latest'
const LITE = ['gemini-3.5-flash-lite', 'gemini-flash-lite-latest']
const STRONG = [MODEL, 'gemini-3.8-flash', 'gemini-3.5-flash']
const uniq = (a) => [...new Set(a)]
// fast: qısa söhbət cavabları. Qalan işlərdə (dərman, elmi analiz) yüngül model gecikməyə görə yox, yalnız güclülər xəta verəndə işə düşür
const FAST_CHAIN = uniq([...LITE, ...STRONG]), STRONG_CHAIN = uniq([...STRONG, ...LITE])
const FAST_WAIT = 6_000, STRONG_WAIT = 15_000, TIMEOUT = 60_000

export const hasKey = () => !!KEY
export const modelName = () => MODEL
const retryable = (e) => /Gemini (503|429|404|500)|timeout|aborted|fetch failed|JSON qaytarmadı/i.test(e.message)

/**
 * @param {{system: string, messages: {role: 'user'|'ai', text: string, image?: {mime: string, data: string}}[], json?: boolean, temperature?: number, fast?: boolean}} o
 */
export function gemini(o) {
  const chain = o.fast ? FAST_CHAIN : STRONG_CHAIN, wait = o.fast ? FAST_WAIT : STRONG_WAIT
  return new Promise((resolve, reject) => {
    const stop = new AbortController()
    let next = 0, running = 0, done = false, timer
    const finish = (fn, v) => { if (done) return; done = true; clearTimeout(timer); fn(v); stop.abort() }
    const start = () => {
      clearTimeout(timer)
      const model = chain[next++]
      running++
      call(model, o, stop.signal).then((v) => finish(resolve, v), (e) => {
        running--
        if (done) return
        if (!retryable(e)) return finish(reject, e)
        console.warn(`${model} əlçatan deyil (${e.message.slice(0, 40)}), növbəti model`)
        if (next < chain.length) start()
        else if (!running) finish(reject, e)
      })
      const late = next < chain.length && (o.fast || !LITE.includes(chain[next]))
      if (late) timer = setTimeout(() => { console.warn(`${model} gecikir, növbəti model də başlayır`); start() }, wait)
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
  if (!json) return text
  try { return JSON.parse(text) } catch { throw new Error('Gemini JSON qaytarmadı') }
}
