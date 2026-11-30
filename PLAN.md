# PLAN — yavaş-yavaş, addım-addım

## Mərhələ 1 — kliklənən prototip ✅ (2026-11-30)
- [x] React + TypeScript (Vite) layihəsi
- [x] FİN kodla giriş (ailə üzvü / həkim) — hələlik yoxlamasız demo
- [x] Ailə üzvü əlavə etmək (dializ)
- [x] Gündəlik dializ nəticəsi formu
- [x] Qayda əsaslı xəbərdarlıq (çəki artımı, təzyiq, nəbz, pis hiss) — DEMO hədlər
- [x] Ailə ekranında böyük xəbərdarlıq qutusu
- [x] Həkim FİN kodla pasiyenti tapır, tarixçəni görür
- [x] Yazı ölçüsü (3 pillə) + güclü kontrast, yadda qalır
- Məlumat yalnız brauzerdə (localStorage)

## Mərhələ 1b — dəstək, abunə, həkim xülasəsi (2026-11-30, branch stage2-support)
- [x] Dəstək və təlimlər: hamiləlik, yeni ana, ilk yardım — həkim + psixoloq + ailə + təcili əlamətlər (WHO/NHS/UNICEF)
- [x] Rəsmi qurum videoları (yalnız WHO, NHS, Qırmızı Xaç və s.; oEmbed ilə yoxlanılmış) + altyazı dili
- [x] Aylıq / illik ailə abunəsi (demo, ödəniş yoxdur; qiymətlər owner-dən)
- [x] Əhval sorğusu PHQ-4 (2 həftədə bir)
- [x] Həkim xülasəsi: hazırkı fiziki + psixoloji vəziyyət, indiyədək olan problemlər tarixi ilə
- [x] AI məsləhətçi (Gemini, server/index.mjs): yoxlanılmış bilik bazası, təcili halda 103, model məşğul olanda ehtiyat model
- [ ] Klinik mütəxəssis (həkim + psixoloq) məzmunu təsdiqləməlidir

## Mərhələ 1c — sübut əsaslı qərar dəstəyi (CPIP əsas prinsipi, 2026-11-30)
- [x] Elmi analiz: dəqiqləşdirici suallar → Europe PMC-dən 30–40 məqalə → AI yalnız HƏRFİ sitat seçir → server sitatı abstraktda sözbəsöz yoxlayır (tapılmasa atılır) → istinadsız iddia göstərilmir
- [x] Sarı marker: həkim mənbəni açanda nəticənin əsaslandığı cümlələr işarələnir; PubMed / tam mətn / DOI linkləri
- [x] Sübut səviyyəsi: təlimat > meta-analiz > sistematik icmal > RCT > ... ; səbəb qrupları (psixoloji, endokrin, allergik, dermatoloji...)
- [x] Bütün yaş qrupları: yaş ilk sual, axtarışa yaş filtri (körpə/uşaq/yeniyetmə/yaşlı/hamiləlik)
- [x] Şəkil (yalnız görünəni təsvir, diaqnoz yox) və PDF (dəyərlər sözbəsöz) — istifadəçi təsdiqləyir
- [x] Dializ həyəcan siqnalı: "bu səviyyədə qalsa nəyə səbəb ola bilər" + "Elmi əsasını göstər"
- [x] Yaxınlar (FİN + telefon): qırmızı siqnalda avtomatik bildiriş — onların ekranında
- [x] Tibbi tarixçə + hazırkı dərmanlar (həkim və ya özü daxil edir)
- [x] Resept yoxlaması: dərman → təsiredici maddə → rəsmi FDA təlimatı (openFDA/DailyMed) × tarixçə/yaş/dərmanlar → həkimə qeyd + hərfi sitat
- [ ] SMS/WhatsApp bildiriş — provayder lazımdır (məs. yerli SMS şlüzü); hazırda yalnız tətbiq daxilində
- [ ] myGov / TRƏS: FİN ilə analizləri avtomatik götürmək — RƏSMİ API və razılaşma olmadan mümkün deyil (docx §6, §16). Adapter yeri saxlanılıb; indilik PDF/şəkil/əl ilə
- [ ] Azərbaycanda qeydiyyatlı dərman reyestri ilə uyğunlaşdırma (hazırda ticarət adı → maddə AI ilə + FDA-da təsdiq)
- [x] Rəqəmsal psixoloq: seans (mətn + səs: Chrome az-AZ tanıma, Gemini TTS oxuma), hər dəfə bir sual, MI/KDT/ÜST valideynlik; uşağa təsir sualında 30+ məqalə analizi və yalnız sübutla izah
- [x] Təhlükəsizlik: uşaq zorakılığı/özünə zərər açar sözləri → 116 111 / 102 / 103 (AI-dan asılı olmadan)
- [x] Uşaq rəsmi/şəkli: yalnız təsvir, rəsmlə diaqnoz qoyulmadığı açıq deyilir
- [x] Seans transkripti + xülasə (SOAP-a yaxın); pasiyent razılığı ilə real psixoloq FİN kodla görür (+ həkim qeydləri, PHQ-4)
- [x] Psixoloq qəbulu (intake): ana, ata, bacı-qardaş, partnyor, ətraf, həyat hadisələri — bir-bir sual; xülasədə "Ailə və ətraf" bölməsi
- [x] Ailə psixoloqu: hər üzv öz FİN-i ilə ayrıca seans → paylaşılan xülasələr birləşir → ailə mənzərəsi + elmi sübutla fikirlər
- [x] Mütəxəssisin qərarı: qeydiyyatlı psixoloq/həkim assistentin qeydlərinə baxıb müalicə planı yazır (metodlar, tezlik, məqsəd)
- [x] Həkim/psixoloq kataloqu (Instagram kimi): lent, profil, işlər şəbəkəsi, dövlət/özəl, onlayn/oflayn, iş saatları, xəstəxana
- [x] Torpilsiz: pulla yuxarı çıxmaq yoxdur; reytinq yalnız görüşə gəlmiş pasiyentin rəyindən (hər görüşə bir rəy)
- [x] AI ilə yaradılmış iş qəbul edilmir: faylda AI izi (C2PA/IPTC, generator adları) yoxlanılır + mütəxəssis "real işimdir" təsdiqi
- [x] Görüş təyini: boş saat seçimi, demo ödəniş, ləğv, görüşdən sonra rəy
- [x] Bank kimi giriş: rol → FİN → 4 rəqəmli PIN (cihazda heş), 5 səhvdə 5 dəq blok
- [x] Mobil tətbiq (PWA): Android "Telefona yüklə", iPhone "Əsas ekrana əlavə et"; offline qabıq, tibbi API keşlənmir
- [x] WhatsApp üslubu (refero WhatsApp.com design system): krem fon, ağ/yaşıl mesaj qabarcıqları, oval sahə, mikrofon ↔ göndər düyməsi
- [x] Assistentə ad vermək (sağ yuxarıda "✏️ Ad ver"); ad seansda istifadə olunur
- [x] Şifrəli bulud ehtiyat nüsxəsi: FİN+PIN → açar yalnız brauzerdə (PBKDF2 → AES-GCM); server oxuya bilmir; hər dəyişiklikdən 2 san sonra avtomatik
- [x] Tətbiqi silib yenidən yükləyəndə: FİN → "Məlumatları geri gətir" → köhnə PIN; serverdə 5 səhvdə 15 dəq blok
- [x] Web versiya (WhatsApp Web kimi): kompüterdə QR/8 rəqəmli kod → telefonda təsdiq → açar ECDH ilə uçdan-uca şifrəli ötürülür
- [x] Həyat qərarları (tələbə, ixtisas seçimi): MI, qərar balansı, dəyərlər (ACT), Holland, SDT, ailə sistemləri; tələbə/ana/ata/ailə üçün ayrı-ayrı, konkret detallara əsaslanan məsləhət
- [x] Səsli mesaja avtomatik səsli cavab (yazmağa ərinən üçün)
- [x] Kamera (razılıqla): hər mesajda bir kadr → görünən qeyri-verbal davranışın neytral təsviri (emosiya etiketi yox, kimlik yox, kadr saxlanmır) → psixoloq bunu yalnız incə sual üçün istifadə edir
- [ ] Kamera: klinik psixoloqla yoxlanılmalı; Aİ AI Aktı emosiya tanımanı təhsil/iş yerində qadağan edir — bu modul yalnız şəxsi istifadə üçün
- [x] Koç rejimi ("🧭 Sahəni araşdır" və ya söhbətdə avtomatik): bilməli olduqların, 7 günlük "özünü peşədə sına" planı, pulsuz qanuni kitablar (Open Library, sahə açar sözləri ilə süzülür), real təcrübə/kurs səhifələri (Gemini + Google Search, link yoxlanılır), YouTube/Google axtarış linkləri, sonra müzakirə
- [ ] Google Search (grounding) pulsuz limiti çox azdır — ödənişli plan və ya ayrıca axtarış API
- [ ] 4 rəqəmli PIN zəifdir: real versiyada server tərəfi giriş + SMS OTP, daha uzun PIN/biometrik
- [ ] Real ödəniş (bank/kart provayderi), video görüş linki, SMS OTP, lisenziyanın rəsmi reyestrdən yoxlanılması, şikayət/moderasiya
- [ ] App Store / Google Play: PWA-nı Capacitor ilə paketləmək (developer hesabları owner-dən)
- [ ] Real paylaşma üçün backend: hazırda məlumat bir brauzerdədir — psixoloq başqa kompüterdən görə bilməz
- [ ] Gemini pulsuz limiti: bir elmi analiz ≈ 6 çağırış; çox istifadədə 429 — ödənişli plan və ya keş

## Mərhələ 2 — UI-ni yaşlılarla yoxlamaq
- [ ] 1–2 yaşlı insanla sınaq: nə çətin oldu?
- [ ] Səsli oxuma (ekrandakı xəbərdarlığı səslə oxumaq)
- [ ] Rəqəm daxil etmə üçün daha böyük klaviatura / +/− düymələri
- [ ] Trend qrafiki (çəki və təzyiq — son 2 həftə)

## Mərhələ 3 — backend və təhlükəsizlik
- [ ] Java 21 + Spring Boot API, PostgreSQL
- [ ] Real giriş: FİN + telefon SMS/OTP (sonra myGov/ASAN imza araşdırılır)
- [ ] Rollar: pasiyent, ailə (qəyyum), həkim; həkim yalnız pasiyentin **icazəsi** ilə görür
- [ ] Audit log: kim, nə vaxt, kimin məlumatına baxdı
- [ ] Şifrələmə, məlumatın silinməsi/ixracı
- [ ] Həkim hər xəstə üçün öz xəbərdarlıq hədlərini təyin edir

## Mərhələ 4 — bildirişlər və yeni modullar
- [ ] Ailə üzvünə push / SMS bildiriş
- [ ] Yeni modullar: təzyiq (hipertoniya), şəkər (diabet), ürək çatışmazlığı
- [ ] Analiz PDF yükləmə

## Mərhələ 5 — CPIP vizyonu (docx)
- Ailə ağacı / irsi risk, psixoloji modul, elmi mənbə ilə izah, TƏBİB/TRƏS inteqrasiyası

## Açıq suallar (owner)
- Abunə: pulsuz, yoxsa ailə üçün aylıq ödəniş?
- İlk real pilot: hansı dializ mərkəzi / həkim?
- Ad: "Ailə Sağlıq Köməkçisi" qalsın?
