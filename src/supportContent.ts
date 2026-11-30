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
    videos: [],
    sources: [],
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
    videos: [],
    sources: [],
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
    videos: [],
    sources: [],
  },
]
