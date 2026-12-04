// Gemini çağırışı — açar yalnız serverdə. Model məşğul olanda (503/429/404/timeout) növbəti modelə keçir.
const KEY = process.env.GEMINI_API_KEY
const MODEL = process.env.GEMINI_MODEL || 'gemini-flash-latest'
const FALLBACKS = [MODEL, 'gemini-3.8-flash', 'gemini-3.5-flash', 'gemini-flash-lite-latest'].filter((m, i, a) => a.indexOf(m) === i)

export const hasKey = () => !!KEY
export const modelName = () => MODEL

/**
 * @param {{system: string, messages: {role: 'user'|'ai', text: string, image?: {mime: string, data: string}}[], json?: boolean, temperature?: number}} o
 */
export async function gemini(o) {
  let lastErr
  for (const model of FALLBACKS) {
    try { return await call(model, o) } catch (e) {
      lastErr = e
      if (!/Gemini (503|429|404|500)|timeout|aborted/i.test(e.message)) throw e
      console.warn(`${model} əlçatan deyil (${e.message.slice(0, 40)}), növbəti model`)
    }
  }
  throw lastErr
}

async function call(model, { system, messages, json = false, temperature = 0.1 }) {
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': KEY },
    signal: AbortSignal.timeout(60_000),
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
