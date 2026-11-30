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
