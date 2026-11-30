/**
 * Dəstək və təlim modulu — məzmun.
 * QAYDA: hər tövsiyə rəsmi beynəlxalq mənbəyə (WHO, NHS, UNICEF, Qırmızı Xaç/Aypara) əsaslanır.
 * Videolar YALNIZ rəsmi qurum kanallarındandır (youtuber yox). Hər video ID oEmbed ilə yoxlanılıb.
 * Məzmunu klinik mütəxəssis (həkim + psixoloq) real istifadədən əvvəl təsdiqləməlidir.
 */

export type Lang = 'az' | 'tr' | 'ru' | 'en'

export interface Video {
  id: string // YouTube ID
  title: string // Azərbaycanca qısa ad
  channel: string // rəsmi qurum
  lang: Lang // videonun öz dili
}

export interface Section {
  role: 'doctor' | 'psych' | 'family' | 'danger'
  title: string
  points: string[]
}

export interface Topic {
  key: string
  icon: string
  title: string
  intro: string
  sections: Section[]
  videos: Video[]
  sources: { name: string; url: string }[]
}

export const LANG_NAMES: Record<Lang, string> = { az: 'Azərbaycan', tr: 'Türk', ru: 'Rus', en: 'İngilis' }

export const ROLE_TITLES: Record<Section['role'], string> = {
  danger: 'Təcili əlamətlər — dərhal 103 və ya həkim',
  doctor: 'Həkim nə tövsiyə edir',
  psych: 'Psixoloq nə tövsiyə edir',
  family: 'Ailə nə etməlidir',
}

export const TOPICS: Topic[] = [
  {
    key: 'pregnancy',
    icon: '🤰',
    title: 'Hamiləlik',
    intro: 'Hamiləlik dövründə müntəzəm həkim nəzarəti, düzgün qidalanma və emosional dəstək ana və körpənin sağlamlığı üçün əsasdır.',
    sections: [
      {
        role: 'danger',
        title: '',
        points: [
          'Uşaqlıq yolundan qanaxma',
          'Şiddətli baş ağrısı, gözlərin qaralması, bulanıq görmə',
          'Qıcolma və ya huşun itməsi',
          'Qarında şiddətli ağrı',
          'Yüksək hərarət',
          'Vaxtından əvvəl maye (suyun) gəlməsi',
          'Körpənin hərəkətlərinin azalması və ya dayanması',
          'Üz və əllərin qəfil şişməsi, nəfəs darlığı',
        ],
      },
      {
        role: 'doctor',
        title: '',
        points: [
          'İlk həkim müayinəsi mümkün qədər tez — 12-ci həftədən əvvəl.',
          'ÜST (WHO) hamiləlik boyu ən azı 8 həkim görüşü tövsiyə edir.',
          'Fol turşusu və dəmir — yalnız həkimin təyin etdiyi dozada.',
          'Siqaret, alkoqol və həkimin yazmadığı dərmanlardan uzaq durun.',
          'Təzyiq, şəkər və çəki hər görüşdə yoxlanılmalıdır.',
        ],
      },
      {
        role: 'psych',
        title: '',
        points: [
          'Narahatlıq və əhval dəyişkənliyi tez-tez olur — bu zəiflik deyil.',
          'Hisslərinizi yaxın biri ilə bölüşün; tək qalmayın.',
          'Kiçik, xoş gündəlik fəaliyyətlər planlayın (gəzinti, sevdiyiniz iş).',
          '"Mən bacarmayacağam" kimi fikirləri qeyd edin və daha real fikirlə əvəz etməyə çalışın (ÜST-ün "Thinking Healthy" metodu).',
          '2 həftədən çox davam edən kədər, ümidsizlik və ya maraq itkisi varsa — həkimə və ya psixoloqa deyin.',
        ],
      },
      {
        role: 'family',
        title: '',
        points: [
          'Həkim görüşlərinə birlikdə gedin.',
          'Ev işlərini bölüşün, istirahətinə şərait yaradın.',
          'Təcili əlamətləri əzbərləyin və 103 nömrəsini hazır saxlayın.',
          'Tənqid yox, dəstək: "necəsən?" soruşun və dinləyin.',
        ],
      },
    ],
    videos: [
      { id: "ZVd3ndf2xQ8", title: "Sağlam hamiləlik və antenatal qulluq", channel: "İctimai Səhiyyə və İslahatlar Mərkəzi", lang: "az" },
      { id: "vg-IrC8QIdA", title: "Hamiləlikdə 13 təhlükə əlaməti — nə vaxt həkimə", channel: "Tommy's (Böyük Britaniya xeyriyyə təşkilatı)", lang: "en" },
      { id: "LFTAerrHUCs", title: "Hamiləlikdə hansı simptomlar normaldır", channel: "NHS", lang: "en" },
      { id: "78BvzWM6-gs", title: "Körpənin hərəkətləri azalanda nə etməli", channel: "Tommy's", lang: "en" },
      { id: "_afr5olIpTM", title: "Ana və körpə üçün skrininq testləri", channel: "NHS", lang: "en" },
      { id: "M9AiRgYVKk0", title: "Hamiləlikdə izləmə", channel: "T.C. Sağlık Bakanlığı", lang: "tr" },
      { id: "cfg70wIw42Q", title: "Hamiləlikdə psixoloji dəyişikliklər", channel: "T.C. Sağlık Bakanlığı", lang: "tr" },
    ],
    sources: [
      { name: "ÜST — Hamiləlikdə antenatal qulluq tövsiyələri (2016)", url: "https://www.who.int/publications/i/item/9789241549912" },
      { name: "ÜST — Thinking Healthy: perinatal depressiyaya psixoloji yanaşma", url: "https://www.who.int/publications/i/item/WHO-MSD-MER-15.1" },
      { name: "NHS — Antenatal qulluq və görüşlər", url: "https://www.nhs.uk/pregnancy/your-pregnancy-care/your-antenatal-care-and-appointments/" },
      { name: "NHS — Pre-eklampsiya", url: "https://www.nhs.uk/conditions/pre-eclampsia/" },
      { name: "NHS — Körpənin hərəkətləri", url: "https://www.nhs.uk/pregnancy/keeping-well/your-babys-movements/" },
    ],
  },
  {
    key: 'newmother',
    icon: '👶',
    title: 'Yeni ana (doğuşdan sonra)',
    intro: 'Doğuşdan sonrakı ilk 6 həftə ana üçün də, körpə üçün də ən həssas dövrdür.',
    sections: [
      {
        role: 'danger',
        title: '',
        points: [
          'ANADA: güclü qanaxma (bir saatda bir bez tam islanır)',
          'ANADA: yüksək hərarət, pis qoxulu axıntı',
          'ANADA: şiddətli baş ağrısı, sinə ağrısı, nəfəs darlığı',
          'ANADA: ayaqda (baldırda) ağrı, qızartı və şişkinlik',
          'ANADA: özünə və ya körpəyə zərər vermək fikirləri — DƏRHAL kömək istəyin',
          'KÖRPƏDƏ: yaxşı əmmir, qıcolma, sürətli nəfəs',
          'KÖRPƏDƏ: hərarət və ya bədəni soyuq, çox halsız',
          'KÖRPƏDƏ: ilk gün dərinin saralması, ovuc və ayaqaltının sarı olması',
        ],
      },
      {
        role: 'doctor',
        title: '',
        points: [
          'ÜST doğuşdan sonra ilk 6 həftədə ən azı 4 yoxlama tövsiyə edir: ilk 24 saat, 3-cü gün, 7–14-cü gün, 6-cı həftə.',
          'İlk 6 ay yalnız ana südü (ÜST və UNICEF tövsiyəsi).',
          'Körpəni arxası üstə, öz düz yatağında, yastıqsız və oyuncaqsız yatırın.',
          'Peyvənd təqviminə əməl edin.',
        ],
      },
      {
        role: 'psych',
        title: '',
        points: [
          'İlk 2 həftədə ağlamaq, əsəbilik, yorğunluq çox anada olur ("baby blues") — adətən öz-özünə keçir.',
          '2 həftədən çox davam edirsə və ya ağırlaşırsa, bu doğuşdan sonrakı depressiya ola bilər — müalicə olunur, həkimə deyin.',
          'Yuxu imkanı yaradın: körpə yatanda siz də dincəlin, gecə növbəsini bölüşün.',
          'Kömək istəmək normaldır. Mükəmməl ana olmaq lazım deyil.',
          'Real olmayan şeylər görmək/eşitmək, qəribə fikirlər — təcili haldır (103).',
        ],
      },
      {
        role: 'family',
        title: '',
        points: [
          'Ananın yeməyinə, yuxusuna və istirahətinə şərait yaradın.',
          'Əhvalını izləyin: geri çəkilmə, ümidsizlik, yuxusuzluq varsa — həkimə aparın.',
          'Qonaq sayını məhdudlaşdırın, ana yorulmasın.',
        ],
      },
    ],
    videos: [
      { id: "d7svMUXW9wE", title: "Körpəni 6 ayına qədər yalnız ana südü ilə qidalandırın", channel: "İctimai Səhiyyə və İslahatlar Mərkəzi", lang: "az" },
      { id: "gFL0_GW_K3A", title: "Depressiya nədir?", channel: "İctimai Səhiyyə və İslahatlar Mərkəzi", lang: "az" },
      { id: "KBlVBOP7TGc", title: "Doğuşdan sonrakı depressiyanı necə tanımaq", channel: "NHS", lang: "en" },
      { id: "b649YtE2_NQ", title: "Doğuşdan sonrakı depressiya \"baby blues\"-dan fərqlidir", channel: "Mayo Clinic", lang: "en" },
      { id: "1FxFU_xfAzQ", title: "Depressiya haqqında danışaq — körpəli analar", channel: "Dünya Səhiyyə Təşkilatı (WHO)", lang: "en" },
      { id: "equtp1G2gXg", title: "Doğuşdan sonrakı təhlükə əlamətləri (rus altyazılı)", channel: "AWHONN (ABŞ tibb bacıları assosiasiyası)", lang: "ru" },
      { id: "kYD2MLAjpzs", title: "Doğuşdan sonra qanaxma", channel: "SASH NHS Maternity Education", lang: "en" },
      { id: "hKVxVfCGHqw", title: "Körpə döşü düzgün tuturmu?", channel: "NHS", lang: "en" },
      { id: "Ia8KFydHab4", title: "Düzgün əmizdirmə vəziyyəti", channel: "Halk Sağlığı Genel Müdürlüğü (Türkiyə)", lang: "tr" },
      { id: "NO2vbtjNk2c", title: "Körpənin təhlükəsiz yuxusu", channel: "Lullaby Trust", lang: "en" },
    ],
    sources: [
      { name: "ÜST — Doğuşdan sonrakı qulluq tövsiyələri (2022)", url: "https://www.who.int/publications/i/item/9789240045989" },
      { name: "ÜST — Thinking Healthy", url: "https://www.who.int/publications/i/item/WHO-MSD-MER-15.1" },
      { name: "NHS — Doğuşdan sonrakı depressiya və baby blues", url: "https://www.nhs.uk/mental-health/conditions/postnatal-depression/" },
      { name: "NHS — Doğuşdan sonrakı psixoz", url: "https://www.nhs.uk/mental-health/conditions/post-partum-psychosis/" },
      { name: "NHS — Əmizdirmə: vəziyyət və döşə tutma", url: "https://www.nhs.uk/baby/breastfeeding-and-bottle-feeding/breastfeeding/positioning-and-attachment/" },
      { name: "NHS — Körpənin təhlükəsiz yuxusu (SIDS)", url: "https://www.nhs.uk/baby/caring-for-a-newborn/sudden-infant-death-syndrome-sids/" },
    ],
  },
  {
    key: 'firstaid',
    icon: '🩹',
    title: 'İlk yardım',
    intro: 'Təcili halda ilk dəqiqələr həyat xilas edir. Əvvəlcə özünüzün təhlükəsizliyini yoxlayın və 103-ə zəng edin.',
    sections: [
      {
        role: 'danger',
        title: '',
        points: [
          'Huşsuzdur və normal nəfəs almır → 103 + ürək masajı',
          'Güclü qanaxma → yaraya möhkəm basın',
          'İnsult əlamətləri (Ü-Ə-N-Z): Üz əyilir, Əl qalxmır, Nitq pozulur, Zaman — dərhal 103',
          'Boğulma: danışa və öskürə bilmir',
        ],
      },
      {
        role: 'doctor',
        title: '',
        points: [
          'Böyüklərdə ürək masajı: sinənin ortasına, dəqiqədə 100–120 dəfə, 5–6 sm dərinlikdə. Təlim keçmisinizsə 30 basqı : 2 nəfəs.',
          'Nəfəs alan, amma huşsuz insanı yan üstə (bərpa vəziyyəti) qoyun.',
          'Yanıqda: yanmış yeri 20 dəqiqə sərin axar suyun altında saxlayın. Buz, yağ, pasta sürtməyin.',
          'Böyük boğulursa: kürəyə 5 zərbə, sonra qarına 5 basqı. 1 yaşdan kiçik körpədə qarına yox, sinəyə 5 basqı.',
        ],
      },
      {
        role: 'family',
        title: '',
        points: [
          'Ailədə ən azı bir nəfər rəsmi ilk yardım kursu keçsin (Qızıl Aypara, Qırmızı Xaç).',
          'Evdə ilk yardım çantası və vacib nömrələr siyahısı olsun.',
        ],
      },
    ],
    videos: [
      { id: "PxiIJ8y82jA", title: "İlkin tibbi yardım", channel: "Səhiyyə Nazirliyi", lang: "az" },
      { id: "grBujEt6888", title: "İnsultun əsas əlamətləri", channel: "İctimai Səhiyyə və İslahatlar Mərkəzi", lang: "az" },
      { id: "BQNNOh8c8ks", title: "Böyüklərdə ürək masajı (CPR)", channel: "St John Ambulance", lang: "en" },
      { id: "M4ACYp75mjU", title: "Yalnız əllərlə ürək masajı", channel: "American Heart Association", lang: "en" },
      { id: "avYRvVHAvfM", title: "Körpədə ürək masajı", channel: "St John Ambulance", lang: "en" },
      { id: "ewmbiHraztk", title: "Boğulma — ilk yardım", channel: "British Red Cross", lang: "en" },
      { id: "oswDpwzbAV8", title: "Körpə boğulanda nə etməli", channel: "St John Ambulance", lang: "en" },
      { id: "NxO5LvgqZe0", title: "Güclü qanaxma", channel: "St John Ambulance", lang: "en" },
      { id: "0AuQ30idF0c", title: "Yanıq — ilk yardım", channel: "British Red Cross", lang: "en" },
      { id: "ktWWVndWsxQ", title: "Bərpa vəziyyəti (yan üstə qoymaq)", channel: "NHS", lang: "en" },
      { id: "2p0rUIKkX50", title: "İnsult: FAST əlamətləri", channel: "NHS", lang: "en" },
      { id: "pXt_Rc7HOAg", title: "Böyüklərdə əsas həyat dəstəyi", channel: "Türk Kızılay", lang: "tr" },
      { id: "MJ1gSTyOwZU", title: "0–1 yaş körpədə əsas həyat dəstəyi", channel: "Türk Kızılay", lang: "tr" },
      { id: "xg3NfXVpFI4", title: "0–1 yaş körpədə boğulma", channel: "Türk Kızılay", lang: "tr" },
      { id: "VVV0aZyAYzs", title: "Yanıqda ilk yardım", channel: "Türk Kızılay", lang: "tr" },
      { id: "xhmF4a0Gv8E", title: "Ürək-ağciyər reanimasiyası", channel: "Rusiya Qırmızı Xaçı (Oryol)", lang: "ru" },
      { id: "t3QR0XrZU5c", title: "Körpədə tənəffüs yolunun tutulması", channel: "Rusiya Qırmızı Xaçı (Oryol)", lang: "ru" },
    ],
    sources: [
      { name: "British Red Cross — İlk yardım", url: "https://www.redcross.org.uk/first-aid" },
      { name: "NHS — İnsult (FAST)", url: "https://www.nhs.uk/conditions/stroke/" },
    ],
  },
]
