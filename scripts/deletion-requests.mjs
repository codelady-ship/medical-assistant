#!/usr/bin/env node
// #80 Silmə tələbləri (məsul şəxs üçün). Mühit: KV_REST_API_URL, KV_REST_API_TOKEN, RECOVERY_KEY.
//   node --env-file=.env scripts/deletion-requests.mjs list
//   node --env-file=.env scripts/deletion-requests.mjs done ST-XXXXXXXX   (silmə bitəndən sonra: tələb də silinir)
// Silməzdən əvvəl həmin e-poçta yazıb kimliyi yoxlayın. FİN-i bilmək kimliyi sübut etmir.
import { closeRequest, listRequests } from '../server/deletion.mjs'

const [cmd = 'list', ref] = process.argv.slice(2)
if (cmd === 'list') {
  const all = await listRequests()
  console.log(all.length ? all.map((r) => `${r.ref}  ${r.at}  ${r.kind}  ${r.email}`).join('\n') : 'Açıq tələb yoxdur')
} else if (cmd === 'done' && ref) {
  const ok = await closeRequest(ref)
  console.log(ok ? `${ref} bağlandı` : `${ref} tapılmadı`)
  if (!ok) process.exitCode = 1
} else { console.error('İstifadə: list | done <nömrə>'); process.exitCode = 1 }
