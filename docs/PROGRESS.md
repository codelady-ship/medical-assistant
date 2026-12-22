# Progress / İrəliləyiş

## 2026-12-04 — Gün 1 (plan qurulması)
- 15 günlük plan 7 günə endirildi (docs/WEEK-PLAN.md); GitHub-da "Gün 1–7" milestone-ları, #1–#15 yeni günlərə bölündü, sənədlərdən funksiya siyahıları issue şərhlərinə yazıldı.
- Yeni issue-lar: #17 mütəxəssis kataloqu, #18 aptek/QR, #19 risk mühərriki və reyestrlər.
- PR #20: stage2-support → main (mövcud prototip + hero video). Bu branch-a merge edildi.
- Hero: GIF → hero.mp4, scroll sürətinə bağlı (cc97fe8, d4463c3). Build keçdi; brauzerdə yoxlanmayıb.
- Bitmiş günlər: 0/7 · Qəbul edilmiş issue: 0/18.
- Sənəd xəritəsi: 631 tələb → docs/FEATURES.md; yeni issue-lar #21–#24; hər gün üçün draft PR (#16, #25–#30).
- Günsonu hesabatı: docs/reports/2026-12-04.md. Gün 1-in kod hissəsi (#1, #2) növbəti sessiyaya keçir.

## 2026-12-06 — Gün 1 davamı (#1)
- #1 tətbiq edildi (75e03b2): ADR-0001…0005, OpenAPI v1 sözləşməsi, STRIDE təhlükə modeli, Spring Boot 3.5.16 / Java 21 skeleti (deny-by-default, feature flag-lar, sintetik rejim qoruyucusu), sintetik fikstürlər + CI qoruyucusu, GitHub Actions CI.
- CI: run 47633607310 — frontend ✓, backend ✓ (11/11 test). Müstəqil review yoxdur → #1 açıq qalır.
- d01.md: 17/98 tələb işarələndi. Növbəti: #2.

## 2026-12-06 — Gün 2 (#3), sahibin tapşırığı ilə
- Sahib Gün 2-yə keçməyi tapşırdı; #2 Gün 1-də açıq qalır.
- #3 (c4d8878): Flyway sxemi (provenans, versiya, tarixçə, append-only audit, psixologiya/genetika ayrıca sxemlərdə), sintetik seed, obyekt səviyyəli giriş (özü / müalicə əlaqəsi / scope + müddət + ləğv yoxlanan razılıq; admin-ə qeyd girişi yoxdur), timeline, müşahidə yazma (provenansı server təyin edir), məlumat lüğəti.
- Testlər: embedded PostgreSQL 18 üzərində 28/28. d02.md: 28/107 tələb.

## 2026-12-07 — Gün 3 (#5), təqvim: Gün 4
- #5 backend: razılıq API (yalnız pasiyent verir; ailə-monitorinqi yalnız ailə üzvünə; scope + ≤1 il; pasiyent və ya alan ləğv edir), ailə qrupu, birdəfəlik dəvət (yalnız SHA-256 saxlanır), ailə paneli API, planlar (qiymət sahib təyin edənə qədər null), sınaq → sandbox yeniləmə → ləğv → bərpa, ödəniş tarixçəsi (append-only, provider=sandbox), admin plan API.
- Qayda B127 testlə: abunə və ailə üzvlüyü heç vaxt qeydə giriş vermir; ailədən çıxanda razılıqlar hər iki istiqamətdə ləğv olunur.
- Testlər: backend 45/45 (FamilySubscriptionTest 15). d03.md: #5 üçün 9/15.

## 2026-12-07 — Gün 3 (#6)
- Dializ seansı API: yaratmaq, siyahı (tarix filtri), redaktə (versiya kilidi + tarixçə), tarixçə, mock cihaz importu (DEVICE, `mock:` etiketi). Baxıcı yalnız `dialysis-entry` razılığı ilə daxil edir. Çəki fərqi heç vaxt maye çəkilməsi kimi göstərilmir. Cihaz idarəsi endpoint-i yoxdur.
- Gündəlik ölçmələr: `GET /observations` (kod/tarix filtri, `vitals` scope); qlükoza və ağrı üçün yoxlama aralıqları.
- Funksiya flag-ları artıq sorğu gövdəsi oxunmazdan əvvəl 404 qaytarır.
- Testlər: backend 58/58 (DialysisTest 12). d03.md: #6 üçün 18/18.

## 2026-12-07 — Gün 3 (#7)
- Dializ UI: trend qrafiki (SVG, boş günlər "məlumat yoxdur", yoxlanmış/yoxlanmamış nöqtələr, cədvəl variantı), göstərici seçimi, son seansın əvvəlki və ortalama ilə müqayisəsi (rəqəmlə, qiymətləndirmə yoxdur), mesajla daxiletmə (qayda əsaslı, AI deyil; önizləmə → təsdiq), ölçülmüş maye isteğe bağlı, çəki fərqi ayrıca göstərilir, server ilə eyni validasiya, həkim görünüşü, mobil.
- Core API klienti yazılıb və test olunub, amma canlı demo hələ brauzer yaddaşı ilə işləyir (#2 girişi və backend deploy lazımdır).

## 2026-12-09 — Gün 6 (#12, #13, #18, #22) · PR #38
- #12 (df6e4f5): psixologiya iş sahəsi, səviyyəli və append-only qeydlər, skrininq çərçivəsi (validasiyasız → bağlı), böhran protokolu, xroniki şablonlar; risk kalkulyatorları söndürülü.
- #13 (3ca880d): bron müvəqqəti saxlama/nəticə/oflayn bron/mütəxəssis ləğvi, həkim təsdiqli e-resept (mock imza, dəyişməz), FHIR R4 sandbox export/import, inteqrasiya reyestri (yalnız sandbox).
- #18 (7249bb5): yoxlanmış aptek kataloqu, 24 saatlıq stok təsdiqi, təchizat sorğusu vəziyyət maşını, şəffaf olmayan QR token, həddi aşmayan buraxılış; aptekçi üçün FİN yolu yoxdur.
- #22 (d210a4a): DICOM yükləmə yoxlaması, allow-list anonimləşdirmə, AES-256-GCM saxlama, razılıqla giriş; AI yoxdur.
- #24 (ba6407c): Expo patch versiyaları → mobil CI yaşıl.
- Lokal testlər: backend 119/119, vitest 131/131, lint 0 xəta, yeni E2E-lər desktop+mobil+axe ✓. Hesabat: docs/reports/2026-12-09.md.

## 2026-12-10 — Gün 7 (#14, #15, #19, #23)
- #14 AI assistent təhlükəsizlik qatı (demo provayder, böhran dayanması, niyyət yoxlaması, çıxış filtri, yalnız pasiyentə açıq tarixçə, həkim üçün məlumat-keyfiyyəti təklifləri + qərar, limit). #19 model/sübut reyestri (heç bir model aktiv deyil, risk göstərilmir; validasiya metrikləri). #23 tərcümə (fərqli həkim təsdiqi). #15 docs/RELEASE-NOTES.md.
- Testlər: AiAssistantTest 7, RiskRegistryTest 5, TranslationTest 2, OpenApiContractTest ✓. Hesabat: docs/reports/2026-12-10.md.
- PR #39 merge olundu (d876f19): main CI ✓, prod-smoke ✓. #14, #15, #19, #23 bağlandı; qalanlar #40-da. **Sprint bitdi: 7/7 gün.**

## 2026-12-10 — sprintdən sonra: #2 giriş (OTP → JWT)
- Gün 1-in tamamlanmamış hissəsi: telefon kodu ilə giriş (yalnız sandbox SMS, +994000000xxx), 15 dəqiqəlik JWT, `/api/v1/me`, admin tərəfindən nömrə qeydiyyatı. Kod/nömrə yalnız HMAC kimi saxlanır; limit və kilid var; FİN qəbul edilmir. AuthTest 6/6, backend 139/139.

## 2026-12-15 — #80 (bir hissəsi): serverdəki şifrəli nüsxənin silinməsi
- İstifadəçi ☁️ işarəsindən "Məlumatlarınız" səhifəsinə keçib serverdəki nüsxəni özü silir (FİN+PIN açarı yoxlanılır, səhv cəhdlər eyni bloka düşür). Geri qaytarmaq yoxdur; bu cihazdakı məlumat qalır.
- Silmədən sonra serverdə yalnız qeyd qalır (id heşi, vaxtlar, PIN yoxlama heşi): audit izi, həm də qoşulu başqa cihaz nüsxəni avtomatik yenidən yarada bilmir. Saxlamanı yalnız eyni FİN+PIN ilə yenidən açmaq olur (təhlükəsizlik skanının tapıntısı).
- Açıq qalır (#80): silmə tələbinin kanalı (sahib, #76 ilə) və Core API-də pilot hesabının silinməsi (tibbi qeydlərin saxlanma müddəti hüquqi qərar tələb edir).

## 2026-12-15 — #80: e-poçt kodu ilə PIN bərpası (sahibin qərarı: myGov kimi, məlumat da qayıtsın)
- İstifadəçi bərpanı özü qoşur: e-poçtunu kodla təsdiqləyir. PIN-i unudanda kodla yeni PIN qoyur, məlumat qayıdır, köhnə PIN və qoşulu cihazlar dayanır. Nüsxə silinibsə də işləyir.
- Yalnız qoşanlar üçün nüsxənin açarı serverdə RECOVERY_KEY ilə şifrəli saxlanılır; bunu həm razılıq mətni, həm məlumat qeydi deyir.
- Review və skandan sonra: PIN yalnız e-poçt kodundan sonra dəyişir; bərpa ünvanı köhnə ünvandakı kodla (və ya 7 gün gözləməklə) söndürülür; paralel yazılar dəyişikliyi geri qaytarmır; cihazda da məlumat varsa, istifadəçi hansının qalacağını seçir; PIN cəhdləri atomik sayılır.
- **Canlı saytda söndürülüdür**: Vercel-də RECOVERY_KEY, RESEND_API_KEY və RECOVERY_FROM yoxdur (sahib əlavə edir). Real məktub göndərilməsi yoxlanmayıb.
- Render bazası: 22 dekabrdan istifadə olunmur, demo bazası backend konteynerinin içindədir (#114).

## 2026-12-16 — #80: silmə tələbi forması
- "Məlumatlarınız" səhifəsində daxil olmadan göndərilən forma: yalnız tələbin növü və cavab üçün e-poçt. FİN və sərbəst mətn qəbul edilmir. Ünvan şəxsi açarla şifrəli saxlanılır, tələb bağlananda (ən geci 180 gün) silinir.
- Heç nə avtomatik silinmir: məsul şəxs `scripts/deletion-requests.mjs` ilə baxır, kimliyi yoxlayır, sonra silir.
- **Canlı saytda söndürülüdür**: Upstash Redis, PIN bərpasının üç açarı və DELETION_NOTIFY_TO lazımdır (sahib). 180 gün müvəqqəti qərardır, hüquqi yoxlama təsdiqləməlidir.
