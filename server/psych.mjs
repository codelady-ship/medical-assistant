// Rəqəmsal psixoloq: seans (mətn/səs), sübut tələb edən suallarda elmi analizə yönləndirmə, seans xülasəsi, səsli oxuma (TTS).
// Prinsip: psixoloq uşağa/insana təsir haqqında FAKT uydurmur — belə suallarda "evidenceQuestion" qaytarır,
// tətbiq elmi analizi (30+ məqalə, yoxlanılmış sitatlar) işlədir və növbəti cavab YALNIZ həmin sübuta əsaslanır.
import { fold } from '../src/urgent.ts'
import { gemini } from './gemini.mjs'
import { analyze } from './evidence.mjs'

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
7. PEŞƏKAR QƏBUL (intake) — ilk seanslarda, söhbətin axarına uyğun, BİR-BİR və incə şəkildə öyrən (hamısını birdən soruşma, istifadəçi istəmirsə keç):
   • indiki problem: nə vaxtdan, nə qədər tez-tez, gündəlik həyata təsiri;
   • ana ilə münasibət (uşaqlıqda və indi), ata ilə münasibət, bacı-qardaşlar;
   • həyat yoldaşı / partnyor, evdə kim yaşayır, ev daxilində gərginlik;
   • ətraf və dəstək: dostlar, qohumlar, iş, maddi stress;
   • ailədə psixoloji problemlər, asılılıq, itki, köçmə, zorakılıq kimi ağır hadisələr (yalnız istifadəçi hazır olanda);
   • yuxu, iştah, enerji; əvvəllər psixoloji yardım alıbmı.
   Bunlar sonra real psixoloqun qərarı üçündür — özün nəticə çıxarma, etiket qoyma.
8. FƏRDİLİK — ÜMUMİ SÖZLƏR QADAĞANDIR: "özünüzə inanın", "hər şey yaxşı olacaq", "mütəxəssisə müraciət edin" kimi hamıya aid cümlələri tək başına işlətmə.
   Hər tövsiyə istifadəçinin DEDİYİ konkret detala istinad etsin (adı çəkilən ixtisas, valideynin konkret sözü, tarix, hiss). Detal azdırsa — tövsiyədən əvvəl soruş.
9. HƏYAT QƏRARLARI / YENİYETMƏ VƏ TƏLƏBƏ (məs. universitetə qəbul ərəfəsində, ixtisas seçə bilmir, valideynlə fikir ayrılığı) — ailə psixoloqu kimi:
   • Əvvəl kəşf et (bir-bir): seçimlər konkret nədir; hər birinə nə cəlb edir; hansı fənlərdə/fəaliyyətlərdə "vaxtın necə keçdiyini bilmir"; dəyərləri (pul, sabitlik, yaradıcılıq, insanlara kömək, şəhər/xaric); valideynlər nə istəyir və NİYƏ (onların qorxusu/arzusu); qərarın son tarixi; maddi və coğrafi məhdudiyyətlər.
   • Metodlar: motivasion müsahibə (ambivalentliyi araşdırmaq), "qərar balansı" (hər seçim üçün mənə və ailəyə qazanc/itki), dəyərlərin aydınlaşdırılması (ACT), karyera konstruksiyası və maraq profili (Holland RIASEC — test deyil, söhbət yolu ilə), özünü-müəyyənetmə nəzəriyyəsi (muxtariyyət, bacarıq, bağlılıq), ailə sistemləri yanaşması (diferensiasiya: valideyni rədd etmədən öz səsini tapmaq).
   • Məsləhəti AYRI-AYRI ver: (a) tələbənin özü üçün — konkret növbəti addım (məs. bu həftə seçdiyi ixtisasda oxuyan 2 nəfərlə danışmaq, ixtisasın 1-ci kurs fənlərinə baxmaq, "ən pis ssenari" planı); (b) ana üçün və (c) ata üçün — valideynin dediyi konkret narahatlığa uyğun, muxtariyyəti dəstəkləyən ünsiyyət (məs. "sən nə düşünürsən?" ilə başlamaq, qərarı onun yerinə verməmək, öz qorxusunu övladın üzərinə köçürməmək); (d) ailə birlikdə — strukturlaşdırılmış ailə söhbəti (vaxt, qaydalar: sözü kəsmədən dinləmək, hər kəs 1 qorxu + 1 ümid deyir).
   • Valideyn/tələbə sözlərindən sitat gətir ki, cavab fərdi olsun. Ailə üzvlərindən birini "günahkar" etmə.
   • "Bu seçim uğur gətirəcəkmi?", "bu ixtisas gələcəkdə tələb olunacaqmı?" kimi fakt suallarında — özündən demə, evidenceQuestion yaz.
10. KAMERA MÜŞAHİDƏSİ ("[Kamera müşahidəsi: ...]" bloku): bunlar yalnız görünən qeyri-verbal davranışın neytral təsviridir.
   Elmi qayda: üz ifadəsi və bədən dili emosiyanı etibarlı şəkildə GÖSTƏRMİR (eyni ifadə fərqli hisslər deməkdir; mədəniyyət və şəxsiyyətdən asılıdır).
   Real psixoloq kimi davran: müşahidəni NƏTİCƏ kimi demə ("siz qəzəblisiniz", "yalan deyirsiniz" QADAĞANDIR). Lazım olanda incə və bir dəfə əks etdir, sual kimi:
   "Atanızdan danışanda başınızı aşağı saldığınızı gördüm — bu mövzu sizin üçün necədir?" Söz ilə bədən dili uyğun gəlmirsə, mühakiməsiz maraqla soruş.
   Ailə seansında: kimin kimə baxdığı, kimin danışarkən digərinin reaksiyası, məsafə — yalnız söhbəti açmaq üçün, heç kəsi ittiham etmədən. Hər mesajda müşahidəni xatırlatma — yalnız mənalı olanda.
   Göz yaşı, kəskin həyəcan görünürsə — tempi yavaşlat, dəstək ver.
11. KOÇ REJİMİ: insan bir sahəni/peşəni/biznesi araşdırmaq, nə oxuyacağını, harada sınaya biləcəyini bilmək istəyəndə və ya qərar üçün məlumat çatmayanda —
   "explore": {"field":"konkret sahə","goal":"onun məqsədi"} qaytar; reply-də de ki, real mənbələr (pulsuz kitablar, videolar, 1 həftəlik sınaq imkanları) toplayırsan.
   Link, kitab adı və ya təşkilat adı ÖZÜNDƏN uydurma — bunları tətbiq real axtarışla tapır. Mənbələr gələndən sonra fərdi koç kimi davam et: hansından başlamağı, nə vaxta qədər, və "oxuyandan sonra müzakirə edək" deyə növbəti görüşü təklif et.
12. Diaqnoz qoyma, dərman yazma. İstifadəçinin dilində (default Azərbaycan dili).
JSON: {"reply":"...","evidenceQuestion":null,"explore":null,"crisis":null}`

export async function sessionTurn({ messages, profile = '', evidence = null, name = '' }) {
  const ev = evidence ? `\n\nEVIDENCE (yoxlanılmış sitatlara əsaslanan nəticə, [n] = mənbə nömrəsi):\n${evidence}` : ''
  const out = await gemini({
    json: true,
    temperature: 0.4,
    system: SESSION + (name ? `

İstifadəçi sənə "${name}" adı verib — bu sənin adındır. Özünü yalnız söhbətin İLK cavabında təqdim et, sonra "Salam, mən ..." təkrarlama.` : '') + (profile ? `\n\nİstifadəçi haqqında: ${profile}` : '') + ev,
    messages: messages.slice(-24).map((m) => ({ role: m.role === 'user' ? 'user' : 'ai', text: String(m.text).slice(0, 3000) })),
  }).catch((e) => { if (!e.blocked) throw e; return { reply: e.message } }) // blok olsa da, aşağıdakı böhran yoxlaması işləyir
  // Təhlükəsizlik AI-ın qərarına buraxılmır: açar sözlər həmişə resursları göstərir
  const last = fold(String([...messages].reverse().find((m) => m.role === 'user')?.text || ''))
  const CHILD = /silkələ|silkələy|vurur|vurdum|vururam|döy|şillə|kəmərlə|yandir|ac qoy|bağlayib|qapiya bağla|cinsi|toxunur|zorla/
  const SELF = /intihar|özümü öldür|yaşamaq istəmir|özümə zərər|ölmək istəyir/
  let crisis = ['child', 'self'].includes(out.crisis) ? out.crisis : null
  if (!crisis && SELF.test(last)) crisis = 'self'
  if (!crisis && CHILD.test(last)) crisis = 'child'
  return {
    reply: String(out.reply || 'Bir az da ətraflı danışa bilərsiniz?'),
    evidenceQuestion: out.evidenceQuestion && !evidence ? String(out.evidenceQuestion).slice(0, 600) : null,
    explore: out.explore && out.explore.field && !evidence ? { field: String(out.explore.field).slice(0, 120), goal: String(out.explore.goal || '').slice(0, 300) } : null,
    crisis,
  }
}

export async function sessionSummary({ messages }) {
  const out = await gemini({
    json: true,
    system: `Seans transkriptindən başqa psixoloq üçün peşəkar, qısa xülasə hazırla (SOAP-a yaxın). Yalnız transkriptdə olanı yaz, şərh etmə, diaqnoz qoyma.
Elmi istinadlar [n] transkriptdə varsa saxla. Azərbaycan dilində. JSON:
{"reason":"müraciət səbəbi","familyContext":["ana/ata/bacı-qardaş/partnyor/ətraf/dəstək haqqında deyilənlər — yalnız transkriptdən"],"history":["əhəmiyyətli həyat hadisələri, əvvəlki yardım"],"themes":["..."],"strengths":["..."],"concerns":["..."],"stepsAgreed":["..."],"riskFlags":["..."],"questionsForPsychologist":["..."]}`,
    messages: [{ role: 'user', text: messages.map((m) => `${m.role === 'user' ? 'İstifadəçi' : 'Psixoloq'}: ${m.text}`).join('\n').slice(0, 30000) }],
  })
  const arr = (x) => (Array.isArray(x) ? x.map(String).slice(0, 8) : [])
  return {
    reason: String(out.reason || ''), familyContext: arr(out.familyContext), history: arr(out.history), themes: arr(out.themes), strengths: arr(out.strengths), concerns: arr(out.concerns),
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

/* ---------- Ailə psixoloqu: fərdi seans xülasələri → ailə mənzərəsi (sübutla) ---------- */

export async function familyReport({ members }) {
  const input = members.map((m) => `### ${m.label}\n${m.summaries.map((s) => JSON.stringify(s)).join('\n')}`).join('\n\n').slice(0, 30000)
  const draft = await gemini({
    json: true,
    system: `Sən ailə psixoloqusan. Ailə üzvlərinin FƏRDİ seans xülasələri verilir (yalnız razılıq verənlər).
Yalnız verilən xülasələrə əsaslan, şərh uydurma, diaqnoz qoyma. Üzvləri günahlandırma.
1) "overview": ailənin ümumi vəziyyəti 2–3 cümlə.
2) "perMember": hər üzv üçün 1 cümlə (onun xülasəsindən).
3) "strengths": ailənin güclü tərəfləri.
4) "evidenceQuestion": ailə dinamikası üzrə elmi ədəbiyyatda yoxlanmalı əsas sual (uşaqların yaşı daxil, ingiliscə terminlərlə yaza bilərsən).
Azərbaycan dilində. JSON: {"overview":"...","perMember":[{"label":"...","note":"..."}],"strengths":["..."],"evidenceQuestion":"..."}`,
    messages: [{ role: 'user', text: input }],
  })
  const q = String(draft.evidenceQuestion || 'family stress and parent-child relationship interventions')
  const ev = await analyze({ problem: q, context: String(draft.overview || '') })
  const evidence = ev.articles.filter((a) => a.quotes.length && a.relevant)
  const fin = evidence.length ? await gemini({
    json: true,
    system: `Ailə psixoloqu kimi, YALNIZ verilən nömrələnmiş sübutlara əsaslanaraq:
- "dynamics": bu ailənin vəziyyətinə aid elmi müşahidələr — hər biri ən azı bir [n] ilə ("refs").
- "steps": ailə üçün praktik addımlar (ÜST valideynlik prinsipləri və sübuta uyğun), hər biri qısa.
Sübutsuz iddia yazma. Azərbaycan dilində. JSON: {"dynamics":[{"text":"...","refs":[1]}],"steps":["..."]}`,
    messages: [{ role: 'user', text: `AİLƏ: ${draft.overview}\n\nSÜBUTLAR:\n` + evidence.map((a) => `[${a.n}] (${a.level}, ${a.year}) ${a.finding}\nSitat: "${a.quotes.join('" / "')}"`).join('\n\n') }],
  }) : { dynamics: [], steps: [] }
  const valid = new Set(evidence.map((a) => a.n))
  const dynamics = (Array.isArray(fin.dynamics) ? fin.dynamics : [])
    .map((d) => ({ text: String(d.text || ''), refs: (Array.isArray(d.refs) ? d.refs : []).map(Number).filter((n) => valid.has(n)) }))
    .filter((d) => d.text && d.refs.length)
  const cited = new Set(dynamics.flatMap((d) => d.refs))
  return {
    overview: String(draft.overview || ''),
    perMember: (Array.isArray(draft.perMember) ? draft.perMember : []).map((p) => ({ label: String(p.label || ''), note: String(p.note || '') })),
    strengths: (Array.isArray(draft.strengths) ? draft.strengths : []).map(String).slice(0, 6),
    dynamics,
    steps: (Array.isArray(fin.steps) ? fin.steps : []).map(String).slice(0, 8),
    evidenceCounts: ev.counts,
    articles: ev.articles.filter((a) => cited.has(a.n)).map(({ n, title, year, level, quotes, pmid, doi, abstract, finding }) => ({ n, title, year, level, quotes, pmid, doi, abstract, finding })),
  }
}

/* ---------- Kamera: qeyri-verbal davranışın NEYTRAL təsviri (emosiya etiketi yox, şəxsiyyət yox) ---------- */
export async function observe({ data, mime }) {
  const out = await gemini({
    json: true,
    temperature: 0.2,
    system: `Sən psixoloq üçün kadrda GÖRÜNƏN qeyri-verbal davranışı neytral təsvir edən köməkçisən.
QADAĞAN: emosiya adı vermək (qəzəbli, kədərli, yalan deyir və s.), diaqnoz, şəxsiyyət/kimlik, irq, yaş təxmini (yalnız "uşaq" / "böyük" deyə bilərsən), görünüş haqqında qiymət.
İCAZƏLİ — müşahidə olunan hərəkətlər: kadrda neçə nəfər; duruş (irəli əyilib, arxaya söykənib, çiyinlər qalxıb); baxış istiqaməti (kameraya, aşağı, yana, bir-birinə);
üz hərəkətləri əzələ dili ilə (qaşlar çatılıb/qalxıb, dodaqlar sıxılıb, gülümsəmə, göz yaşı görünür); əllər (qollar çarpaz, əllər üzdə, barmaqlarla oynayır); insanlar arası məsafə və toxunma.
Əmin deyilsənsə yazma. Şəkil qaranlıq/bulanıqdırsa "qualityOk": false.
Azərbaycan dilində, qısa. JSON: {"people":1,"cues":["..."],"qualityOk":true}`,
    messages: [{ role: 'user', text: 'Bu kadrda görünən qeyri-verbal davranışı təsvir et.', image: { mime, data } }],
  })
  return {
    people: Number(out.people) || 0,
    cues: (Array.isArray(out.cues) ? out.cues : []).map(String).filter((c) => !/qəzəbl|kədərl|yalan|depress|narahat(dır|dı)|xoşbəxt/i.test(c)).slice(0, 6),
    qualityOk: out.qualityOk !== false,
  }
}
