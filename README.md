# Ailə Sağlıq Köməkçisi · Family Health Assistant

[![CI](https://github.com/codelady-ship/medical-assistant/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/codelady-ship/medical-assistant/actions/workflows/ci.yml)
[![prod-smoke](https://github.com/codelady-ship/medical-assistant/actions/workflows/prod-smoke.yml/badge.svg)](https://github.com/codelady-ship/medical-assistant/actions/workflows/prod-smoke.yml)
![Data](https://img.shields.io/badge/data-synthetic%20only-orange)
![Status](https://img.shields.io/badge/status-demo%20MVP-blue)

Ailələr üçün xroniki xəstəlikləri (ilk modul: **dializ**) evdən izləmək, ailə üzvləri və həkimlə təhlükəsiz paylaşmaq üçün köməkçi.
A helper for families to track chronic care at home (first module: **dialysis**) and to share it safely with relatives and clinicians.

> ⚠️ **Tibbi cihaz deyil.** Diaqnoz qoymur, resept yazmır, dializ aparatını idarə etmir. Yalnız **sintetik (uydurma) məlumat** istifadə olunur. Təcili halda **103**.
> **Not a medical device.** No diagnosis, no prescribing, no device control. **Synthetic data only.**

---

## 🔗 Linklər / Links

| | URL |
|---|---|
| 🌐 **Canlı demo (frontend)** | https://medical-assistant-khaki.vercel.app |
| ⚙️ **Backend API** | https://medassist-core.onrender.com |
| ❤️ Sağlamlıq yoxlaması / Health check | https://medassist-core.onrender.com/actuator/health |
| ℹ️ API məlumatı / Info | https://medassist-core.onrender.com/api/v1/meta/info |
| 📘 API sözləşməsi / Contract (OpenAPI 3.1) | [`docs/api/openapi.yaml`](docs/api/openapi.yaml) |
| 📝 Buraxılış qeydləri / Release notes | [`docs/RELEASE-NOTES.md`](docs/RELEASE-NOTES.md) |

> Backend Render-in pulsuz planındadır: istifadə olunmayanda yatır, ilk sorğu ~50 saniyə çəkə bilər.
> The backend runs on Render's free plan, so the first request after idle can take about 50 seconds.

---

## 🖼️ Görünüş / Screenshots

| Giriş səhifəsi (desktop) | Giriş səhifəsi (mobil) |
|---|---|
| ![Landing desktop](docs/screenshots/landing-desktop.png) | <img src="docs/screenshots/landing-mobile.png" alt="Landing mobile" width="260"> |

| Ailə paneli — xəbərdarlıq | Ailə paneli (mobil) |
|---|---|
| ![Family dashboard](docs/screenshots/family-dashboard.png) | <img src="docs/screenshots/family-mobile.png" alt="Family mobile" width="260"> |

| Həkim paneli | Admin paneli | Daxil olma |
|---|---|---|
| ![Doctor](docs/screenshots/doctor-dashboard.png) | ![Admin](docs/screenshots/admin-dashboard.png) | ![Login](docs/screenshots/login.png) |

The screenshots come from a local build with synthetic accounts. To regenerate them, see [`scripts/readme-screenshots.mjs`](scripts/readme-screenshots.mjs).

**Dizayn prinsipləri / Design principles**
- Yaşlılar üçün: 3 yazı ölçüsü (**Aa**), yüksək kontrast, böyük düymələr, sadə dil.
- İki dil: Azərbaycan və İngilis (**EN** düyməsi).
- Mobil üçün aşağı menyu; desktop üçün üst menyu.
- Klaviatura ilə tam idarə.
- `prefers-reduced-motion` dəstəklənir: animasiya söndürülə bilər.
- Hər build axe ilə avtomatik əlçatanlıq testindən keçir.
- Giriş səhifəsinin fon videosu scroll ilə idarə olunur: insan və robot əlləri birləşir, sonra holoqrafik anatomiyaya keçir.

---

## 👥 Rollar və imkanlar / Roles & features

| Rol / Role | Nə edir / What it does |
|---|---|
| **Ailə / pasiyent** | Ailə üzvü əlavə edir, dializ seansını yazır (əl ilə və ya mətn), trendlərə və xəbərdarlıqlara baxır. Ailə paneli, psixoloq, mütəxəssis axtarışı, AI məsləhətçi və sübut analizi də buradadır. |
| **Tibb bacısı (demo)** | Yalnız icazə vermiş xəstəni FİN ilə açır, dializ qeydlərini görür və yazır, verilən dərmanları qeyd edir. Silmək PIN ilə təsdiqlənir (demo imza, SİMA qoşulmayıb) |
| **Həkim** | Pasiyenti FİN ilə tapır (yalnız müalicə əlaqəsi və ya razılıq ilə, auditlə), pasiyentə xas hədlər təyin edir, xəbərdarlıqları təsdiqləyir, qeydlər yazır. |
| **Psixoloq** | Seanslar, ev tapşırıqları, gizli qeydlər. Giriş yalnız pasiyentin ayrıca razılığı ilə. |
| **Aptekçi** | Resepti yalnız pasiyentin QR kodu ilə açır, FİN ilə axtarış yoxdur. Stok və dərman sorğuları da buradadır. |
| **Tədqiqatçı** | Yalnız aqreqat saylar (k-anonimlik), heç vaxt fərdi qeyd görmür. |
| **Admin** | Abunə planları, mütəxəssis və aptek yoxlanışı, model və sübut reyestri. Tibbi qeydlərə girişi yoxdur. |

**Demo girişi (frontend):** ailə FİN `7XYZ789` (xəstə `5ABC123`), aptek `1APT001`. İlk girişdə 4 rəqəmli PIN yaradırsınız.
**Backend demo hesabları (sandbox OTP, demo kodu `246810`):**
- pasiyentlər: `+994000000001–003`
- həkimlər: `+994000000101–102`
- ailə üzvü: `+994000000201`
- admin: `+994000000901`

---

## 🏗️ Arxitektura / Architecture

```mermaid
flowchart LR
  U[Brauzer / PWA<br/>React 19 + Vite] -->|HTTPS| V[Vercel<br/>static + /api functions]
  V -->|AI / evidence| G[(Gemini, Europe PMC,<br/>openFDA — server-side)]
  U -->|Bearer JWT · CORS| C[Core API<br/>Java 21 · Spring Boot 3.5]
  M[Mobil<br/>Expo / React Native] -->|HTTPS| C
  C --> D[(PostgreSQL<br/>Flyway V1–V15)]
  C -.sandbox only.-> X[SMS · FHIR · myGov · ödəniş]
```

**Core API-nin təhlükəsizlik prinsipləri / Core API principles**
- **FİN identifikatordur, giriş üsulu deyil.** Giriş telefon kodu (OTP) ilə olur və 15 dəqiqəlik JWT verilir. FİN yalnız HMAC kimi saxlanır.
- Hər sorğuda serverdə yoxlanır: **razılıq** (scope, müddət, ləğv), **müalicə əlaqəsi**, **RBAC**.
- **Audit:** bütün əməliyyatlar yalnız əlavə olunan (append-only) jurnala yazılır.
- Abunə klinik giriş vermir. Psixologiya qeydləri ayrıca sxemdə saxlanır.
- Hər modul öz **feature flag**-ı arxasındadır və default olaraq söndürülüdür.
- Data rejimi `synthetic` deyilsə, tətbiq başlamır.

**Modullar (backend flag → issue):**
- dializ (#6), ailə və abunə (#5), klinik xəbərdarlıqlar (#8), həkim FİN axtarışı (#9), bildirişlər (#10)
- ailə tarixçəsi, genetika və analizlər (#11), psixologiya və xroniki xəstəliklər (#12), görüş, e-resept və FHIR (#13)
- mütəxəssis kataloqu (#17), aptek və QR (#18), risk modeli və sübut reyestri (#19), tədqiqat (#21), DICOM (#22), tərcümə (#23)
- AI assistent (#14), giriş (#2)

---

## 📁 Struktur / Repository layout

```
├── src/                 React frontend (landing, dashboards, i18n, dialysis, family, pharmacy, …)
├── api/ · server/       Vercel serverless API (AI advisor, evidence analysis, cloud sync)
├── backend/             Core API — Spring Boot, Flyway migrations, integration tests, Dockerfile
├── mobile/              Expo / React Native shell (secure storage, https-only client)
├── e2e/ · e2e-prod/     Playwright: desktop + mobile + axe; read-only production smoke
├── docs/                ADRs, OpenAPI, threat model, data dictionary, clinical rules, reports
├── public/              PWA manifest, icons, hero video
├── render.yaml          Render blueprint (backend; PostgreSQL is on Neon)
└── vercel.json          Vercel config (frontend + /api)
```

---

## 🚀 Lokal işə salmaq / Run locally

**Frontend**
```bash
npm install
npm run dev            # http://localhost:5173
```

**Backend** (Java 21 + PostgreSQL)
```bash
cd backend
DB_PASSWORD=... ./mvnw spring-boot:run        # http://localhost:8080
# or with Docker:
docker build -t medassist-core backend && docker run -p 8080:8080 -e DB_HOST=host.docker.internal -e DB_PASSWORD=... medassist-core
```
Modulları açmaq üçün: `MEDASSIST_FEATURES_FLAGS_DIALYSIS=true` və s.

**Login example (sandbox):**
```bash
curl -X POST localhost:8080/api/v1/auth/otp/start -H 'Content-Type: application/json' -d '{"phone":"+994000000001"}'
curl -X POST localhost:8080/api/v1/auth/otp/verify -H 'Content-Type: application/json' -d '{"challengeId":"…","code":"……"}'
curl localhost:8080/api/v1/me -H "Authorization: Bearer <accessToken>"
```

---

## ✅ Testlər / Tests

| Command | What runs |
|---|---|
| `npm run lint` | oxlint |
| `npm test` | Vitest unit tests (frontend, server, mobile) and the synthetic-data guard |
| `npm run test:e2e` | Playwright on desktop and mobile, plus axe accessibility checks |
| `cd backend && ./mvnw verify` | Integration tests on embedded PostgreSQL (140+), including the OpenAPI contract test |

**CI on every PR** runs six jobs: `frontend`, `backend`, `e2e`, `mobile`, `docker` (image + health + auth smoke), and the Vercel preview.
**Production:** `prod-smoke` runs after every merge and every 6 hours. It is read-only.

---

## ☁️ Deploy

- **Frontend:** a merge to `main` triggers a Vercel production deploy, which `prod-smoke` then checks.
- **Backend:** a merge to `main` triggers a Render deploy, defined in [`render.yaml`](render.yaml).
  - Render generates the secrets (`MEDASSIST_JWT_SECRET`, `MEDASSIST_OTP_KEY`, `MEDASSIST_FIN_HMAC_KEY`).
  - CORS allows only the Vercel domain.
  - The database is a free Neon PostgreSQL. `DB_URL` on Render holds its JDBC string (user and password inside); an empty database is built by Flyway, schema and synthetic seed.
    - Use Neon's **direct** string (host without `-pooler`): Flyway needs session locks, which the pooler does not support.
    - Use the **Java** format, `jdbc:postgresql://<host>/<db>?user=…&password=…&sslmode=require`. Keep `sslmode=require`: without it the driver may fall back to an unencrypted connection. With `user:password@host` the driver prints the password in the logs; if that happens, rotate it.
    - Rollback: remove `DB_URL`; the old `DB_*` variables take over while the Render database still exists. Rows written to Neon are not copied back.
    - Delete the old Render database only after the `render.yaml` change is on `main` and synced.
- **Merge rule:** merge only when lint, unit, build, E2E, backend and Docker all pass. If production breaks, revert first.
- **Database migrations (Flyway), rollback note (#68):**
  - Seeds are numbered `V1000+`, so a new schema migration (`V15`, `V16`, …) sorts below the already applied seeds on the live Render database. `spring.flyway.out-of-order: true` in `application.yml` lets it apply. This flag is **permanent**: every future `V16+` also applies out of order. `FlywayUpgradePathTest` covers this upgrade path.
  - Once `V15`/`V1002` are applied in production, **never revert the migration files or the out-of-order flag**. The previous build would fail Flyway validation on start-up ("applied migration not resolved locally"), and the backend would stay down.
  - To roll back, revert only the Java/frontend code. If an older build must run against the upgraded database, set `SPRING_FLYWAY_IGNORE_MIGRATION_PATTERNS=*:missing,*:future` on Render (`V15` counts as *missing* and `V1002` as *future*; `*:missing` alone is not enough).

---

## 📌 Status və məhdudiyyətlər / Status & limitations

This is a 7-day sprint (4–10 Dec 2026) MVP: **a synthetic-data demo, not a clinical release.** Remaining work is tracked in [#40](https://github.com/codelady-ship/medical-assistant/issues/40).

**Hələ yoxdur / Not done yet:**
- **Giriş:** real SMS yoxdur; demo backend-də sabit demo kodu (`246810`) istifadə olunur. Frontend-də "Server girişi (beta)" yalnız giriş və öz dializ seanslarını göstərir; qalan ekranlar hələ prototip yaddaşındadır
- **AI:** real provayder qoşulmayıb; assistent demo rejimindədir
- **Risk:** klinik təsdiqli risk modeli yoxdur, ona görə **heç vaxt risk faizi göstərilmir**
- **Əməliyyat:** monitorinq, şifrəli backup və yük testləri yoxdur
- **Klinik istifadə:** klinik, hüquqi və etik təsdiq tələb olunur

---

## 📚 Sənədlər / Documentation

- [ADRs](docs/adr) — architecture decisions (FIN ≠ auth, synthetic only, clinical safety boundaries, API versioning)
- [Threat model](docs/security/THREAT-MODEL.md) · [Data dictionary](docs/DATA-DICTIONARY.md) · [FHIR mapping](docs/FHIR-MAPPING.md)
- [Clinical rules](docs/CLINICAL-RULES.md) · [Design](docs/DESIGN.md) · [Features (631 requirements)](docs/FEATURES.md)
- [Sprint plan](docs/WEEK-PLAN.md) · [Progress](docs/PROGRESS.md) · [Daily reports](docs/reports)

---

## 🔒 Lisenziya və icazə / License & access

**AZ:** Bütün hüquqlar qorunur, bu açıq mənbəli layihə deyil. Kodu yalnız [LICENSE](LICENSE) faylındakı qaydada, jalilova.antiqa@gmail.com ünvanından yazılı icazə aldıqdan sonra istifadə etmək olar. Repozitoriyaya dəvət özü istifadə icazəsi deyil.

**EN:** All rights reserved; this is not open source. The code may be used only after written permission from jalilova.antiqa@gmail.com, as described in [LICENSE](LICENSE). An invitation to the repository is not by itself a permission to use the code.
