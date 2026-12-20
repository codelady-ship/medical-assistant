// AI sorğularının limiti: bir ünvan pulsuz Gemini kvotasını təkbaşına bitirməsin.
// Bir Wi-Fi-dakı hamı eyni ünvanı bölüşür, ona görə hədd geniş götürülüb; böyük tədbir üçün AI_BUDGET ilə artırılır.
// Yaddaşdadır, yəni hər server nüsxəsi ayrıca sayır və çox ünvanlı hücumu dayandırmır; Redis qoşulsa, kvTry-a keçirilə bilər.
const WINDOW = 10 * 60_000, BUDGET = Number(process.env.AI_BUDGET) || 300, MAX_KEYS = 5_000
// Bir sorğuda bir neçə model çağırışı və ya böyük fayl
const HEAVY = new Set(['/api/evidence/analyze', '/api/evidence/read-file', '/api/rx/check', '/api/psych/explore', '/api/psych/family', '/api/pharmacy/read-stock'])
const used = new Map()

/** IPv6-da bir istifadəçi bütöv /64 şəbəkəsinə sahibdir, ona görə ilk dörd qrup götürülür. */
export function clientKey(ip) {
  if (!ip.includes(':') || ip.includes('.')) return ip || 'unknown'
  const [head, tail] = ip.toLowerCase().split('::'), a = head ? head.split(':') : [], b = tail ? tail.split(':') : []
  const groups = tail === undefined ? a : [...a, ...Array(Math.max(0, 8 - a.length - b.length)).fill('0'), ...b]
  return groups.slice(0, 4).map((g) => g.replace(/^0+(?=.)/, '')).join(':')
}

/** 0: icazə var; əks halda neçə saniyə gözləmək lazımdır. Rədd olunan sorğu hesaba yazılmır. */
export function waitFor(ip, url, now = Date.now()) {
  const key = clientKey(ip), cost = HEAVY.has(url) ? 5 : 1
  let e = used.get(key)
  if (!e || e.until <= now) {
    used.delete(key)
    if (used.size >= MAX_KEYS) {
      for (const [k, v] of used) if (v.until <= now) used.delete(k)
      if (used.size >= MAX_KEYS) used.delete(used.keys().next().value) // ən köhnəsi
    }
    used.set(key, e = { n: 0, until: now + WINDOW })
  }
  if (e.n + cost > BUDGET) return Math.ceil((e.until - now) / 1000)
  e.n += cost
  return 0
}

export const resetLimits = () => used.clear()
