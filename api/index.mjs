// Vercel funksiyası: /api/* sorğularının hamısı bura yönləndirilir (vercel.json), işi server/index.mjs görür.
import { handle } from '../server/index.mjs'

export default function handler(req, res) {
  // rewrite: əsl yol ?__path=... parametrindədir
  const p = new URL(req.url, 'http://x').searchParams.get('__path')
  if (p && p.startsWith('/api/')) req.url = p
  return handle(req, res)
}
