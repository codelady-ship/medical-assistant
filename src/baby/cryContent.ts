/**
 * Körpə ağlaması köməkçisi (#46) — AZ/EN məzmun.
 * Tövsiyələr NHS, UNICEF və Lullaby Trust-ın ictimai rəhbərliyinə əsaslanır.
 * Videolar yalnız rəsmi qurum kanallarındandır; ID-lər YouTube oEmbed ilə yoxlanılıb (2026-12-13).
 * KLİNİK TƏSDİQ GÖZLƏYİR: real istifadədən əvvəl pediatr məzmunu təsdiqləməlidir.
 * İngilis mətni Azərbaycan mətnindən güclü iddia etmir.
 */
import type { DoctorFlag, Emergency, Reason, Sign, Why } from './cry'

type L = { az: string; en: string }
export interface CryVideo { id: string; title: L; channel: string }

export const UI = {
  title: { az: 'Körpə niyə ağlayır?', en: 'Why is my baby crying?' },
  lead: {
    az: 'Ağlamanı yazın və bir neçə suala cavab verin. Köməkçi ehtimal olunan səbəbləri və nə edə biləcəyinizi göstərir.',
    en: 'Record the crying and answer a few questions. The helper shows possible reasons and what you can try.',
  },
  notDiagnosis: {
    az: 'Bu diaqnoz deyil. Səsə görə ağlama növünü tanımaq elmi cəhətdən təsdiqlənməyib — səs yalnız zəif ipucudur, əsas sizin cavablarınızdır. Narahatsınızsa, həkimə müraciət edin.',
    en: 'This is not a diagnosis. Recognising the type of cry from sound is not scientifically validated — the sound is only a weak hint; your answers matter most. If you are worried, contact a doctor.',
  },
  privacy: {
    az: '🔒 Səs yalnız bu cihazda təhlil olunur, serverə göndərilmir və yadda saxlanmır.',
    en: '🔒 The sound is analysed only on this device; it is not sent to a server or stored.',
  },
  back: { az: '← Geri', en: '← Back' },
  step1: { az: '1. Ağlamanı yazın (istəyə görə)', en: '1. Record the crying (optional)' },
  record: { az: '🎙️ 10 saniyə yaz', en: '🎙️ Record 10 seconds' },
  stop: { az: '⏹ Dayandır', en: '⏹ Stop' },
  recording: { az: 'Yazılır… {n} san', en: 'Recording… {n} s' },
  demo: { az: 'Sintetik nümunə səslə sına', en: 'Try with a synthetic sample' },
  micDenied: {
    az: 'Mikrofon icazəsi verilmədi. Narahat olmayın — yalnız suallarla da işləyir.',
    en: 'Microphone permission was not given. No problem — it also works with the questions only.',
  },
  micMissing: { az: 'Bu brauzerdə səs yazmaq mümkün deyil. Suallarla davam edin.', en: 'Recording is not available in this browser. Continue with the questions.' },
  heard: { az: 'Səsdə nə eşidildi', en: 'What the sound showed' },
  hint: {
    rhythmic: { az: 'ritmik, təkrarlanan ağlama', en: 'rhythmic, repeating cry' },
    suddenLong: { az: 'qəfil başlayan uzun ağlama', en: 'sudden, long cry' },
    intermittent: { az: 'fasilələrlə, arabir ağlama', en: 'on-and-off crying with pauses' },
    highPitch: { az: 'səs çox incə idi', en: 'the sound was very high-pitched' },
    unclear: { az: 'səs aydın deyil — telefonu körpəyə yaxın tutub yenidən yazın və ya suallarla davam edin', en: 'sound unclear — hold the phone closer and record again, or continue with the questions' },
  },
  step2: { az: '2. Təcili əlamət varmı?', en: '2. Any urgent signs?' },
  step3: { az: '3. Bir neçə sual', en: '3. A few questions' },
  show: { az: 'Nəticəni göstər', en: 'Show result' },
  again: { az: 'Yenidən başla', en: 'Start again' },
  age: { az: 'Körpənin yaşı', en: "Baby's age" },
  lastFeed: { az: 'Son qidalanmadan nə qədər keçib?', en: 'Time since the last feed?' },
  burped: { az: 'Qidalanmadan sonra gəyirdibmi?', en: 'Was the baby burped after the feed?' },
  wetNappy: { az: 'Bez yaş və ya çirklidirmi?', en: 'Is the nappy wet or dirty?' },
  awake: { az: '1 saatdan çoxdur oyaqdırmı?', en: 'Awake for more than 1 hour?' },
  signs: { az: 'Nə görürsünüz? (bir neçəsini seçə bilərsiniz)', en: 'What do you notice? (choose any)' },
  doctorQ: { az: 'Bunlardan biri varmı?', en: 'Any of these?' },
  emergencyTitle: { az: '🚨 Dərhal 103-ə zəng edin və ya təcili tibbi yardıma gedin', en: '🚨 Call 103 (emergency number in Azerbaijan) now or go to emergency care' },
  emergencyText: {
    az: 'Seçdiyiniz əlamət(lər) təcili ola bilər. Bu halda səbəb axtarmayın — körpəni həkim görməlidir.',
    en: 'The sign(s) you chose can be urgent. Do not look for a reason now — the baby needs to be seen by a doctor.',
  },
  call: { az: '📞 103-ə zəng et', en: '📞 Call 103' },
  resultTitle: { az: 'Ehtimal olunan səbəblər (daha ehtimaldan başlayaraq)', en: 'Possible reasons (most likely first)' },
  why: { az: 'Niyə belə düşünürük', en: 'Why we think so' },
  tryThis: { az: 'Nə edə bilərsiniz', en: 'What you can try' },
  video: { az: 'Video', en: 'Video' },
  doctorTitle: { az: '🩺 Bu gün həkimə (pediatra) müraciət edin; vəziyyət pisləşərsə — 103', en: '🩺 Contact a doctor (paediatrician) today; if things get worse — 103' },
  highPitchNote: {
    az: 'Yazıdakı səs çox incə idi. Bu səs ölçüsü təsdiqlənməyib və tək başına heç nə demir. Amma körpə zəif, incə və fasiləsiz, adi ağlamasından fərqli ağlayırsa — bu təcili əlamətdir: 103.',
    en: 'The recorded sound was very high-pitched. This sound measure is not validated and means nothing on its own. But if the baby has a weak, high-pitched, continuous cry, unlike their usual cry — that is an urgent sign: 103.',
  },
  audioUsed: { az: 'Səs ipucu da nəzərə alındı (zəif çəki ilə).', en: 'The sound hint was also considered (low weight).' },
  neverShake: {
    az: '⚠️ Körpəni heç vaxt silkələməyin. Özünüzü çox yorğun və ya əsəbi hiss edirsinizsə, körpəni arxası üstə öz yatağına təhlükəsiz qoyun, bir neçə dəqiqə başqa otağa keçin, nəfəs alın və ya yaxınınızdan kömək istəyin.',
    en: '⚠️ Never shake a baby. If you feel very tired or angry, put the baby safely on their back in their cot, step into another room for a few minutes, breathe, or ask someone close for help.',
  },
  colic: {
    az: 'Körpə gündə 3 saatdan çox, həftədə 3 gündən çox ağlayırsa, amma başqa cəhətdən sağlamdırsa, bu kolik ola bilər. Kolik adətən 3–4 aylıqda keçir. Kolik üçün damcı və dərmanları yalnız həkimlə məsləhətləşərək istifadə edin.',
    en: 'If a baby cries more than 3 hours a day, on more than 3 days a week, but is otherwise healthy, it may be colic. Colic usually settles by 3–4 months. Use colic drops or medicines only after talking to a doctor.',
  },
  emergencyNow: { az: 'Təcili əlamət seçdiniz — sualların qalanını gözləməyin.', en: 'You chose an urgent sign — do not wait to finish the questions.' },
  loadVideo: { az: '▶ Videonu aç (YouTube)', en: '▶ Open video (YouTube)' },
  videoPrivacy: { az: 'Video yalnız düyməni basanda yüklənir.', en: 'The video loads only when you press the button.' },
  sources: { az: 'Mənbələr', en: 'Sources' },
  pending: { az: 'Məzmun pediatr təsdiqini gözləyir (demo).', en: 'Content is awaiting paediatrician approval (demo).' },
} satisfies Record<string, L | Record<string, L>>

export const AGE_OPTS: { v: 'lt3m' | '3to6m' | 'gt6m'; l: L }[] = [
  { v: 'lt3m', l: { az: '0–3 ay', en: '0–3 months' } },
  { v: '3to6m', l: { az: '3–6 ay', en: '3–6 months' } },
  { v: 'gt6m', l: { az: '6 aydan böyük', en: 'over 6 months' } },
]
export const FEED_OPTS: { v: 'lt1' | '1to2' | '2to3' | 'gt3' | 'unknown'; l: L }[] = [
  { v: 'lt1', l: { az: '1 saatdan az', en: 'under 1 hour' } },
  { v: '1to2', l: { az: '1–2 saat', en: '1–2 hours' } },
  { v: '2to3', l: { az: '2–3 saat', en: '2–3 hours' } },
  { v: 'gt3', l: { az: '3 saatdan çox', en: 'over 3 hours' } },
  { v: 'unknown', l: { az: 'Bilmirəm', en: "Don't know" } },
]
export const YN: { v: 'yes' | 'no' | 'unknown'; l: L }[] = [
  { v: 'yes', l: { az: 'Bəli', en: 'Yes' } },
  { v: 'no', l: { az: 'Xeyr', en: 'No' } },
  { v: 'unknown', l: { az: 'Bilmirəm', en: "Don't know" } },
]

export const SIGNS: Record<Sign, L> = {
  legsUp: { az: 'Ayaqlarını qarnına çəkir, qarnı bərkdir, qızarır', en: 'Pulls legs up to the tummy, tummy feels hard, goes red' },
  rooting: { az: 'Əlini sorur, ağzını açıb döş axtarır', en: 'Sucks hands, opens mouth and searches for the breast' },
  yawning: { az: 'Əsnəyir, gözlərini ovuşdurur, bir nöqtəyə baxır', en: 'Yawns, rubs eyes, stares into space' },
  hotCold: { az: 'Çox isti/tərli və ya soyuq görünür', en: 'Seems too hot/sweaty or cold' },
  calmsHeld: { az: 'Qucağa alanda sakitləşir', en: 'Calms down when held' },
}

/** NHS: dərhal 103 — ilk sırada, hamısı açıq yazılır */
export const EMERGENCY: Record<Emergency, L> = {
  fever: { az: 'Hərarət: 3 aydan kiçikdə 38°C və ya yuxarı; 3–6 ayda 39°C və ya yuxarı', en: 'Temperature: 38°C or higher under 3 months; 39°C or higher at 3–6 months' },
  cold: { az: 'Hərarət 36°C-dən aşağı və ya bədəni soyuq və halsızdır', en: 'Temperature below 36°C, or the body feels cold and the baby is floppy' },
  weakCry: { az: 'Zəif, incə, fasiləsiz ağlama — adi ağlamasından fərqli', en: 'Weak, high-pitched, continuous cry — unlike their usual cry' },
  breathing: { az: 'Nəfəs almaqda çətinlik, xırıltı, döş qəfəsi içəri çəkilir', en: 'Difficulty breathing, grunting, chest sucking in' },
  floppy: { az: 'Çox halsız, yumşaq-boşalmış, oyatmaq çətindir', en: 'Very floppy, drowsy, hard to wake' },
  seizure: { az: 'Qıcolma (titrəmə, qolların-ayaqların ritmik hərəkəti)', en: 'Fit or seizure (shaking, rhythmic jerking of arms or legs)' },
  blue: { az: 'Dəri, dodaqlar və ya dil göyərib, boz və ya çox solğundur', en: 'Skin, lips or tongue blue, grey or very pale' },
  greenVomit: { az: 'Yaşıl qusma və ya qusmada qan', en: 'Green vomit or blood in vomit' },
  rash: { az: 'Stəkanla basanda itməyən səpgi (tünd dəridə ovuc, ayaqaltı, göz qapağının içinə baxın)', en: 'A rash that does not fade when a glass is pressed on it (on darker skin, check palms, soles and inside the eyelids)' },
  mottled: { az: 'Dəri ləkəli-mərmər kimi görünür', en: 'Skin looks mottled or blotchy' },
  fontanelle: { az: 'Başdakı yumşaq yer (əmgək) qabarıb', en: 'The soft spot on the head (fontanelle) is bulging' },
  stiffNeck: { az: 'Boyun sərtdir, başını əyə bilmir', en: 'Stiff neck' },
  notFeeding: { az: 'Heç əmmir / içmir', en: 'Not feeding / drinking at all' },
  noWetNappy: { az: '12 saatdır yaş bez yoxdur', en: 'No wet nappy for 12 hours' },
  bloodPoo: { az: 'Nəcisdə qan', en: 'Blood in the poo' },
  headInjury: { az: '1 yaşdan kiçik körpə başını vurub və ya zədədən sonra özünü qeyri-adi aparır', en: 'A baby under 1 has hit their head, or is acting unusually after an injury' },
}

export const DOCTOR: Record<DoctorFlag, L> = {
  longCrying: { az: 'Uzun müddət ağlayır və heç nə kömək etmir', en: 'Cries for a long time and nothing helps' },
  feverOlder: { az: '6 aydan böyükdə hərarət 39°C və ya yuxarı', en: 'Temperature 39°C or higher over 6 months' },
  fewNappies: { az: 'Bezlər həmişəkindən az yaş olur', en: 'Fewer wet nappies than usual' },
  vomitsFeeds: { az: 'Hər qidalanmadan sonra qusur (xüsusən fəvvarə kimi güclü)', en: 'Vomits after every feed (especially forceful, projectile vomiting)' },
}

export const REASON_TITLE: Record<Reason, L> = {
  hunger: { az: '🍼 Aclıq', en: '🍼 Hunger' },
  wind: { az: '💨 Qaz / köp (hava udub)', en: '💨 Wind / gas (swallowed air)' },
  tired: { az: '😴 Yorğunluq, yuxu istəyi', en: '😴 Tiredness, needs sleep' },
  discomfort: { az: '🧷 Narahatlıq (bez, isti/soyuq)', en: '🧷 Discomfort (nappy, too hot/cold)' },
  closeness: { az: '🤱 Yaxınlıq, qucaq istəyi', en: '🤱 Wants closeness and comfort' },
}

export const WHY: Record<Why, L> = {
  feedGt3: { az: 'Son qidalanmadan 3 saatdan çox keçib', en: 'More than 3 hours since the last feed' },
  feed2to3: { az: 'Son qidalanmadan 2–3 saat keçib', en: '2–3 hours since the last feed' },
  feed1to2: { az: 'Son qidalanmadan 1–2 saat keçib', en: '1–2 hours since the last feed' },
  rooting: { az: 'Əlini sorur / döş axtarır — erkən aclıq əlaməti', en: 'Sucking hands / searching for the breast — an early hunger cue' },
  audioRhythmic: { az: 'Səs ritmik və təkrarlanan idi (zəif ipucu)', en: 'The sound was rhythmic and repeating (weak hint)' },
  notBurped: { az: 'Qidalanmadan sonra gəyirməyib', en: 'Not burped after the feed' },
  legsUp: { az: 'Ayaqlarını qarnına çəkir, qarnı bərkdir', en: 'Pulls legs up, tummy feels hard' },
  justFed: { az: 'Yenicə qidalanıb — hava udmuş ola bilər', en: 'Has just fed — may have swallowed air' },
  audioSudden: { az: 'Ağlama qəfil və uzun başladı (zəif ipucu)', en: 'The cry started suddenly and was long (weak hint)' },
  awakeLong: { az: '1 saatdan çoxdur oyaqdır — yeni doğulmuşlar tez yorulur', en: 'Awake for over an hour — newborns tire quickly' },
  yawning: { az: 'Əsnəyir, gözlərini ovuşdurur', en: 'Yawning, rubbing eyes' },
  audioIntermittent: { az: 'Ağlama fasilələrlə, arabir idi (zəif ipucu)', en: 'The crying came on and off with pauses (weak hint)' },
  wetNappy: { az: 'Bez yaş və ya çirklidir', en: 'Nappy is wet or dirty' },
  hotCold: { az: 'Çox isti və ya soyuq görünür', en: 'Seems too hot or cold' },
  calmsHeld: { az: 'Qucağa alanda sakitləşir', en: 'Calms down when held' },
  always: { az: 'Aydın səbəb görünmür — körpələr bəzən sadəcə yaxınlıq istəyir', en: 'No clear reason — sometimes babies simply want closeness' },
}

export const TIPS: Record<Reason, { tips: L[]; video?: CryVideo }> = {
  hunger: {
    tips: [
      { az: 'Döş və ya şüşə təklif edin. Körpəni saata görə yox, istədikcə qidalandırın.', en: 'Offer the breast or bottle. Feed when the baby wants, not by the clock.' },
      { az: 'Erkən aclıq əlamətlərini izləyin: əl sormaq, ağız açmaq, başı yana çevirmək. Ağlama gec əlamətdir.', en: 'Watch for early hunger cues: sucking hands, opening the mouth, turning the head. Crying is a late cue.' },
      { az: 'Körpə döşü düzgün tutmursa, tibb bacısından və ya ana südü məsləhətçisindən kömək istəyin.', en: 'If the baby does not latch well, ask a nurse or breastfeeding adviser for help.' },
    ],
    video: { id: 'hKVxVfCGHqw', title: { az: 'Körpə döşü düzgün tuturmu?', en: 'Is your baby latched on well?' }, channel: 'NHS' },
  },
  wind: {
    tips: [
      { az: 'Gəyirtmə: körpəni çiyninizə qoyub başını dəstəkləyin, kürəyini yumşaq sığallayın və ya yüngülcə vurun.', en: 'Burping: hold the baby against your shoulder, support the head, and gently rub or pat the back.' },
      { az: 'Başqa vəziyyət: dizinizdə oturdun, çənəsini əlinizlə dəstəkləyin (boğazını yox), bir az qabağa əyib kürəyini sığallayın.', en: 'Another position: sit the baby on your lap, support the chin with your hand (not the throat), lean slightly forward and rub the back.' },
      { az: 'Körpə sakit və oyaq olanda, arxası üstə uzadıb ayaqlarını yavaşca "velosiped sürmə" kimi hərəkət etdirin.', en: 'When the baby is calm and awake, lay them on their back and gently move the legs as if cycling.' },
      { az: 'Qarnını saat əqrəbi istiqamətində çox yüngül masaj edin (qidalanmadan dərhal sonra yox).', en: 'Very gently massage the tummy clockwise (not straight after a feed).' },
      { az: 'Qidalanma zamanı və sonra körpəni bir az dik tutun. Şüşə ilə qidalandırırsınızsa, əmziyin südlə dolu olduğuna baxın.', en: 'Hold the baby fairly upright during and after feeds. With a bottle, keep the teat full of milk.' },
    ],
    video: { id: 'd8tJimekFGo', title: { az: 'Körpəni necə gəyirtmək olar', en: 'How to burp your baby' }, channel: 'UNICEF' },
  },
  tired: {
    tips: [
      { az: 'İşığı azaldın, səs-küyü kəsin, otağı sakitləşdirin.', en: 'Dim the lights, cut the noise, make the room calm.' },
      { az: 'Yavaşca yelləyin, sakit mahnı oxuyun və ya "şşş" səsi çıxarın.', en: 'Rock gently, sing quietly or make a soft "shhh" sound.' },
      { az: 'Körpəni həmişə ARXASI ÜSTƏ, öz düz yatağında, yastıqsız və oyuncaqsız yatırın.', en: 'Always put the baby to sleep ON THEIR BACK, in their own flat cot, with no pillows or toys.' },
    ],
    video: { id: 'NO2vbtjNk2c', title: { az: 'Körpənin təhlükəsiz yuxusu', en: 'Safer sleep for babies' }, channel: 'Lullaby Trust' },
  },
  discomfort: {
    tips: [
      { az: 'Bezi dəyişin, dərinin qızarmadığına baxın.', en: 'Change the nappy and check the skin for redness.' },
      { az: 'İstiliyi sinəsindən və ya boynunun arxasından yoxlayın (əl-ayağı adətən soyuq olur). Tərləyirsə bir qat çıxarın; otaq 16–20°C olsun, çox bükməyin.', en: 'Check warmth on the chest or back of the neck (hands and feet are usually cool). If sweaty, remove a layer; keep the room at 16–20°C and do not over-wrap.' },
      { az: 'İsti və ya soyuq görünürsə, termometrlə hərarəti ölçün. Yuxarıdakı təcili hədlərə çatırsa və ya körpə soyuq və halsızdırsa — 103.', en: 'If the baby seems hot or cold, take their temperature with a thermometer. If it reaches the urgent limits above, or the baby is cold and floppy — 103.' },
      { az: 'Sıxan paltar, etiket və barmaqlara dolanmış tük olub-olmadığına baxın.', en: 'Look for tight clothing, labels, or a hair wrapped around a finger or toe.' },
    ],
  },
  closeness: {
    tips: [
      { az: 'Körpəni qucağınıza alın, dəri-dəriyə təmas edin — ürək döyüntünüz onu sakitləşdirir.', en: 'Hold the baby close, skin-to-skin — your heartbeat helps calm them.' },
      { az: 'Yavaşca yelləyin, otaqda gəzdirin və ya uşaq arabası ilə gəzintiyə çıxın.', en: 'Rock gently, walk around the room, or go for a walk with the pram.' },
      { az: 'Sakit danışın, mahnı oxuyun; ilk həftədən sonra isti vanna kömək edə bilər.', en: 'Talk softly or sing; after the first week a warm bath can help.' },
    ],
    video: { id: 'CFiJLzuh0k0', title: { az: 'Körpəni necə sakitləşdirmək olar', en: 'How to soothe a baby' }, channel: 'UNICEF' },
  },
}

export const SOURCES: { name: L; url: string }[] = [
  { name: { az: 'NHS — Ağlayan körpəni sakitləşdirmək', en: 'NHS — Soothing a crying baby' }, url: 'https://www.nhs.uk/baby/caring-for-a-newborn/soothing-a-crying-baby/' },
  { name: { az: 'NHS — Kolik', en: 'NHS — Colic' }, url: 'https://www.nhs.uk/conditions/colic/' },
  { name: { az: 'UNICEF — Körpəni necə gəyirtmək olar', en: 'UNICEF — How to burp your baby' }, url: 'https://www.unicef.org/parenting/child-care/how-to-burp-baby' },
  { name: { az: 'UNICEF — Körpələr niyə ağlayır?', en: 'UNICEF — Why do babies cry?' }, url: 'https://www.unicef.org/parenting/child-care/why-babies-cry' },
  { name: { az: 'UNICEF — Körpəni necə sakitləşdirmək olar', en: 'UNICEF — How to soothe a baby' }, url: 'https://www.unicef.org/parenting/child-care/how-soothe-baby' },
]
