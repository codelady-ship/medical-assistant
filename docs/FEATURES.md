# Funksiya xəritəsi / Feature traceability

Sənədlərdən (Medical assistant.docx — A, CPIP dossier + Master Prompt + DESIGN — B) və mövcud prototipdən (P) çıxarılmış **631** tələb. Hər biri bir issue-ya və bir sprint gününə bağlıdır; heç biri kənarda qalmır.
Qutu yalnız funksiya kodda, testli və PR-da olanda işarələnir. "Must not" sətirləri qəbul meyarıdır — test ilə yoxlanılır.

Ziddiyyətlər: A010 (Kafka) ↔ B007 (v1-də Kafka yox) → v1-də Kafka yoxdur, hadisələr outbox cədvəli ilə; B098 DESIGN (2) bənövşəyi stil brend deyil — mavi sistem qalib; B045 sosial giriş yalnız təsdiqlənmiş OAuth provayderi ilə.

| Gün | Tarix | Issue-lar | Tələb sayı |
|---|---|---|---|
| 1 | 4 dek | #1 · #2 | 98 |
| 2 | 5 dek | #3 · #4 | 107 |
| 3 | 6 dek | #5 · #6 · #7 | 41 |
| 4 | 7 dek | #8 · #9 · #24 | 60 |
| 5 | 8 dek | #10 · #11 · #17 · #21 | 88 |
| 6 | 9 dek | #12 · #13 · #18 · #22 | 125 |
| 7 | 10 dek | #14 · #15 · #19 · #23 | 112 |

## Gün 1 — 4 dekabr

### #1 — Arxitektura və idarəetmə (42)

- [ ] **A001** Platform positioned as risk assessment and screening referral, never as a diagnostic tool (no cancer diagnosis) <sub>12, 136, 193, 795</sub>
- [ ] **A002** Platform must not replace the doctor, make diagnoses or prescribe treatment on its own <sub>136, 795, 1538</sub>
- [ ] **A003** Modular multi-disease architecture: a new disease module can be added without rewriting the system <sub>469, 531, 636-637</sub>
- [ ] **A004** Shared "Unified Health Intelligence Core" (patient history, data integration, timeline, AI governance) used by all disease modules <sub>622-623</sub>
- [ ] **A005** Each disease module has its own data model, evidence sources, risk algorithm and clinical validation process <sub>636, 931, 1995</sub>
- [ ] **A006** Tech stack: Java 21 + Spring Boot backend, React + TypeScript web, Python + FastAPI AI services, PostgreSQL, Redis, Kafka, Docker <sub>99, 199-228, 1069-1082, 2236-2247</sub>
- [ ] **A007** Modular monolith plus separate AI service plus integration adapters, splittable into services later <sub>2234</sub>
- [ ] **A008** Backend modules: Identity, Patient, Provider Registry, Appointments, Clinical Records, Mental Health, Medication Safety, Prescription, Pharmacy, Lab Integration, Monitoring, Notification, AI Recommendation, Evidence Registry, CPIP Risk Engine, Consent & Audit <sub>2014-2030, 2252-2275</sub>
- [ ] **A009** REST API for communication between modules, plus separate external integration APIs <sub>1079, 2396</sub>
- [ ] **A010** Kafka event stream for prescription, lab, notification and monitoring events <sub>224, 2244</sub>
- [ ] **A011** Redis for cache, sessions, appointment-slot holds and short-lived tokens; never the source of truth <sub>223, 2243, 2378</sub>
- [ ] **A012** Regional data residency and cross-border transfer rules; data is not required to sit in one country or server <sub>722, 1185, 2394</sub>
- [ ] **A013** Multi-region user applications (Patient, Doctor, Researcher, Hospital) <sub>706-707</sub>
- [ ] **A014** Compliance with Azerbaijan Personal Data Law (Art. 9, 13, 15) and information-system registration <sub>240-248</sub>
- [ ] **A015** Legal classification of software as a medical device (FDA CDS guidance, EU MDR/IVDR, EU AI Act), based on actual function <sub>247, 685, 695-696, 1191-1194, 1307</sub>
- [ ] **A016** GDPR compliance for EU expansion <sub>682, 1190</sub>
- [ ] **A017** Follow WHO guidance on ethical medical AI <sub>1193</sub>
- [ ] **A018** Ethics committee approval, legal basis and consent before any research or clinical data use <sub>1031, 1261, 1299</sub>
- [ ] **A019** Hybrid model: integrate with state systems without duplicating them, plus Medical AI's own records and services <sub>1513, 2192, 2199-2204</sub>
- [ ] **A303** Admin panel for system administration <sub>198, 1091</sub>
- [ ] **B001** Position the product as an analytics and decision-support layer that uses permitted data, not a replacement for TRƏS/myGov <sub>b.txt:58, 214, 687</sub>
- [ ] **B002** Scope rule: all-health long-term, but the MVP is limited to 2–4 validated clinical modules (phased module plan, scope control) <sub>b.txt:61, 480, 669, 674, 977</sub>
- [ ] **B003** Tech stack: React+TypeScript frontend (patient, doctor, lab and research interfaces) <sub>b.txt:427-428, 948</sub>
- [ ] **B004** Core backend Java 21 + Spring Boot for API, users/roles, consent, audit, workflow and integration <sub>b.txt:430-431; master.txt:102</sub>
- [ ] **B005** Optional Python/FastAPI AI service for document processing, NLP, bioinformatics and ML (only if justified) <sub>b.txt:433-434, 951; master.txt:102</sub>
- [ ] **B006** Redis cache is optional and never the clinical source of truth <sub>b.txt:445-446</sub>
- [ ] **B007** Modular monolith: no microservices or Kafka in v1 <sub>b.txt:458; master.txt:102</sub>
- [ ] **B008** Preserve the existing React+TS+Vite app; add React Router and a data-fetching layer <sub>master.txt:102</sub>
- [ ] **B009** REST/OpenAPI API contract <sub>master.txt:102, 115</sub>
- [ ] **B010** ADRs, threat model, AGENTS.md and synthetic fixtures (Day 01 deliverables) <sub>master.txt:115</sub>
- [ ] **B011** GitHub Actions CI pipeline <sub>b.txt:448; master.txt:102, 115</sub>
- [ ] **B012** Environment configuration and secrets management (no secrets in repo) <sub>master.txt:102, 106</sub>
- [ ] **B013** Feature flags capability <sub>master.txt:82</sub>
- [ ] **B014** Use synthetic data only for prototypes and demos; real patient/genetic data only after legal basis, ethics approval, consent and governance <sub>b.txt:133, 460, 515, 689, 956; master.txt:88</sub>
- [ ] **B015** Legal/regulatory SaMD intended-purpose classification before clinical use; no clinical/legal compliance claims without review <sub>b.txt:472, 655-657; master.txt:106</sub>
- [ ] **B016** Clinical approval only by a qualified human clinician, never simulated by an agent <sub>master.txt:179</sub>
- [ ] **B017** Define health/genetic data storage location, encryption and audit requirements with partners <sub>b.txt:525</sub>
- [ ] **B018** Persistent sprint state: docs/PROGRESS.md and docs/SPRINT-STATE.json (schema: sprintStart, currentIssue, blockers, evidence…) <sub>master.txt:26, 35-36</sub>
- [ ] **B019** Agent commands davam / report / gün sonu; resume the earliest eligible issue and reconcile with GitHub <sub>master.txt:12, 28-33</sub>
- [ ] **B020** Bilingual AZ/EN daily report in docs/reports/YYYY-MM-DD.md with actual test results and progress maths <sub>master.txt:38-62</sub>
- [ ] **B021** Git workflow: sprint/dNN branches, conventional commits, [DNN] PRs linked to issues, no bypass of protections <sub>master.txt:182</sub>
- [ ] **B022** Never commit confidential references or unlicensed assets; keep approved copies in docs/reference and public/assets/hero <sub>master.txt:23</sub>

### #2 — Kimlik, FİN, OTP, RBAC, razılıq, audit (56)

- [ ] **A020** Platform roles: patient, doctor, psychologist, psychotherapist, pharmacy, laboratory <sub>1541-1549</sub>
- [ ] **A021** Additional roles: researcher, lab specialist, system administrator, authorized system operator <sub>1087-1091, 1553, 1555</sub>
- [ ] **A022** Role-based access control: each role sees only data within its authority <sub>201, 232, 1092, 1178, 2087</sub>
- [ ] **A023** RBAC plus consent-based ABAC rules <sub>2386</sub>
- [ ] **A024** FIN code used as identifier to link to existing electronic health records <sub>1319, 1560</sub>
- [ ] **A025** FIN must never be a login method on its own; strong authentication required <sub>1480, 1561, 2086</sub>
- [ ] **A026** myGov ID integration for identity, with a strong-authentication fallback <sub>2384</sub>
- [ ] **A027** FIN encrypted at rest, access restricted, masked in logs <sub>2085, 2284, 2385</sub>
- [ ] **A028** Account, role and FIN linking in Identity & Access module <sub>2254-2255</sub>
- [ ] **A029** JWT-based API authentication at the gateway <sub>201</sub>
- [ ] **A030** TLS, OAuth 2.0 and SMART on FHIR where applicable (FHIR is not itself a security protocol) <sub>2249, 2387</sub>
- [ ] **A031** Consent management: patient consent to data use and sharing <sub>215, 233, 244, 1179, 2088</sub>
- [ ] **A032** Consent record stores type, purpose, duration and withdrawal <sub>2285, 2402</sub>
- [ ] **A033** Consent withdrawal stops future sharing while honoring legal retention duties <sub>2394</sub>
- [ ] **A034** Every data share checks purpose, consent, user role and legal basis <sub>2394</sub>
- [ ] **A035** Patient can see which data was opened to whom <sub>2098</sub>
- [ ] **A036** Doctor sees only patients with a treatment relationship or legal authority <sub>2097</sub>
- [ ] **A037** Other specialists' notes visible only with permission and authority <sub>1330, 1647-1648</sub>
- [ ] **A038** Each specialist can create and edit only their own notes <sub>1658</sub>
- [ ] **A039** Audit log of every data request, view and change (who, when, what, legal basis) <sub>234, 1180, 1481, 2091, 2300, 2391</sub>
- [ ] **A040** Clinical audit: history of every medical operation <sub>1472</sub>
- [ ] **A041** Audit of data and model changes (security audit) <sub>651</sub>
- [ ] **A042** User activity monitoring <sub>2093</sub>
- [ ] **A043** Revocation of access rights <sub>2094</sub>
- [ ] **A044** Break-glass emergency access: limited, justified, reviewed afterwards <sub>2095, 2392</sub>
- [ ] **A045** Encryption in transit and at rest (database and file storage) <sub>215, 231, 1177, 2092, 2388</sub>
- [ ] **A046** Anonymization and pseudonymization <sub>235, 1181</sub>
- [ ] **A047** Data retention period management <sub>1182, 2096</sub>
- [ ] **A048** Real patient data must not be handed to sponsors or the project team without legal basis and consent <sub>249</sub>
- [ ] **A049** Mental-health notes in a separate logical space with a special access policy <sub>1372, 1476, 1641, 2089, 2389</sub>
- [ ] **A050** Genetic data access separately protected because results affect relatives <sub>1186</sub>
- [ ] **B023** Account, role and data-sharing permissions (Identity & Consent epic, P0) <sub>b.txt:760-762</sub>
- [ ] **B024** Role model: patient, family doctor, specialist/surgeon, laboratory, researcher, health-authority user, family/caregiver, admin <sub>b.txt:47, 107-125, 807-811; master.txt:90, 96</sub>
- [ ] **B025** FIN is an identifier only, never authentication <sub>master.txt:88</sub>
- [ ] **B026** Verified identity / OTP adapter (sandbox) <sub>master.txt:88, 119</sub>
- [ ] **B027** Rate limiting on auth/OTP/lookup <sub>master.txt:88, 106</sub>
- [ ] **B028** Secure sessions <sub>master.txt:88, 106</sub>
- [ ] **B029** Keyed FIN lookup (hash) plus FIN encryption at rest <sub>master.txt:88</sub>
- [ ] **B030** Server-side RBAC with least privilege and strong identification <sub>b.txt:465; master.txt:88, 106</sub>
- [ ] **B031** Object-level authorization on every record <sub>master.txt:88, 106</sub>
- [ ] **B032** Clear, purpose-specific, revocable consent for data processing <sub>b.txt:464, 481; master.txt:88</sub>
- [ ] **B033** Consent scope, expiry and revocation <sub>master.txt:88</sub>
- [ ] **B034** Immediate loss of access when consent is revoked or ends <sub>master.txt:94</sub>
- [ ] **B035** Never store real FINs in URLs, logs, localStorage or GitHub <sub>master.txt:88</sub>
- [ ] **B036** Encryption in transit and at rest <sub>b.txt:466; master.txt:106</sub>
- [ ] **B037** Audit log of who viewed or changed which data, and when <sub>b.txt:467; master.txt:84, 106</sub>
- [ ] **B038** Genetic and health data protected as a special sensitive category <sub>b.txt:469</sub>
- [ ] **B039** Negative authorization tests (cross-patient isolation, revoked consent) <sub>master.txt:106, 119</sub>
- [ ] **B040** Admin: server-side permission checks; admins get no unrestricted patient-record access <sub>master.txt:84</sub>
- [ ] **B041** Mask identifiers in admin UI; no sensitive data in analytics or logs <sub>master.txt:84</sub>
- [ ] **B042** Admin Users page <sub>master.txt:82</sub>
- [ ] **B043** Admin Roles page <sub>master.txt:82</sub>
- [ ] **B044** Admin Audit page (view access/change log) <sub>master.txt:82</sub>
- [ ] **B045** Social sign-in button component (Google/Microsoft variants); use only if an OAuth provider is approved, never as a FIN/OTP substitute <sub>DESIGN (4).md:145-148, 251</sub>
- [ ] **P001** Role choice + FIN + 4-digit PIN login, lockout (prototype; to be replaced by server auth/OTP) <sub>PLAN.md 1c</sub>
- [ ] **P032** Web version via QR/8-digit code, ECDH end-to-end key transfer <sub>PLAN.md 1c</sub>

## Gün 2 — 5 dekabr

### #3 — Verilənlər bazası və pasiyent qeydləri (47)

- [ ] **A051** Unified patient health profile per person <sub>1316, 1559</sub>
- [ ] **A052** Profile stores personal ID data and contact details <sub>1563-1564</sub>
- [ ] **A053** Emergency contact person stored with patient consent <sub>1565</sub>
- [ ] **A054** Store current and past diagnoses and chronic conditions <sub>976-977, 1320, 1566-1567, 2289</sub>
- [ ] **A055** Store surgery history <sub>978, 1568</sub>
- [ ] **A056** Store doctors' medical notes and encounters (exams, consultations) <sub>1321, 1572, 2288</sub>
- [ ] **A057** Store current and past prescriptions and medication history <sub>979, 1323, 1574, 1576</sub>
- [ ] **A058** Store drug allergies and prior adverse drug reactions <sub>1324-1325, 1569-1570, 2293</sub>
- [ ] **A059** Store allergy, contraindication and side effect as separate concepts <sub>1354</sub>
- [ ] **A060** Store past screening, exam and biopsy results <sub>980-981</sub>
- [ ] **A061** Store symptom history and self-reported wellbeing <sub>982, 1328</sub>
- [ ] **A062** Store reproductive and hormonal history <sub>809, 983</sub>
- [ ] **A063** Store lifestyle and environmental factors (smoking, alcohol, activity, diet, BMI, occupational and environmental exposure with duration and intensity) <sub>986-993, 2473</sub>
- [ ] **A064** Unified chronological health timeline across years (labs, family, genetics, diseases, exams, metrics) <sub>477-484, 587, 867, 1578-1587</sub>
- [ ] **A065** Each timeline event shows source, creating specialist and confirmation status <sub>1588</sub>
- [ ] **A066** Provenance on every record: source, created date, entered-by, verification status, edit history <sub>2302</sub>
- [ ] **A067** Data source enum: GOVERNMENT, CLINIC, PATIENT, DEVICE, MEDICAL_AI <sub>2317</sub>
- [ ] **A068** Patient-entered values never presented as lab or certified-device results <sub>1478, 1944, 2302</sub>
- [ ] **A069** Relational, auditable data model (users, patient_profiles, patient_identifiers, practitioners, encounters, conditions, observations, medication_requests/dispenses, allergies, appointments, etc.) <sub>2279-2301</sub>
- [ ] **A070** Data quality and completeness check on ingest <sub>1121</sub>
- [ ] **A071** Duplicate and conflict detection on patient data <sub>1122, 2324</sub>
- [ ] **A072** Normalize data to a standardized format <sub>1123</sub>
- [ ] **A073** Data dictionary <sub>1293</sub>
- [ ] **A074** Encrypted object storage for lab PDFs and medical documents <sub>2008, 2245</sub>
- [ ] **A075** Patient-supplied documents stored as an alternative source when integration is unavailable <sub>2217</sub>
- [ ] **A076** Patient can view own medical history (GET /patients/me, /timeline) <sub>2163, 2400-2401</sub>
- [ ] **A077** Health history updated whenever new data arrives <sub>919, 1129</sub>
- [ ] **A078** Patient portal web application <sub>198, 2238</sub>
- [ ] **B046** PostgreSQL with JPA and Flyway migrations <sub>b.txt:436-437; master.txt:102, 123</sub>
- [ ] **B047** Docker / Docker Compose local environment <sub>b.txt:448; master.txt:102, 123</sub>
- [ ] **B048** Data model: users, roles, patients, doctors, organizations, relationships, consent <sub>master.txt:104</sub>
- [ ] **B049** Data model: conditions, observations, dialysis sessions, documents, notes <sub>master.txt:104</sub>
- [ ] **B050** Data model: lab, genetic and psychology records (separately stored) <sub>master.txt:104; b.txt:375</sub>
- [ ] **B051** Data model: conversations/messages, extraction drafts, rules, alerts, notifications, subscriptions, audit <sub>master.txt:104</sub>
- [ ] **B052** Every record carries owner, source, timestamps, permissions and modification history <sub>master.txt:104</sub>
- [ ] **B053** Unified longitudinal patient profile combining medical, lab, genetic, family, psychological and lifestyle data <sub>b.txt:60, 69, 338</sub>
- [ ] **B054** Health profile: personal history, medications, allergies, lifestyle and symptoms (P0) <sub>b.txt:766-767, 483</sub>
- [ ] **B055** Intake fields: age, sex, symptoms, history, family history, medications, prior tests, lifestyle <sub>b.txt:815-816</sub>
- [ ] **B056** Personal history fields: prior diagnoses, biopsies, polyps, treatments, screenings <sub>b.txt:416</sub>
- [ ] **B057** Lifestyle/environment fields: tobacco, alcohol, nutrition, physical activity, occupation, environmental exposure <sub>b.txt:417</sub>
- [ ] **B058** Data provenance/reliability tracking per data point <sub>b.txt:304, 666</sub>
- [ ] **B059** Data validation and manual-review flag for inconsistent units, dates or reference ranges <sub>b.txt:664-666</sub>
- [ ] **B060** Health Intelligence Graph: linked entities (relatives, diseases, variants, tests, symptoms, lifestyle, psych, evidence) with provenance; the graph never diagnoses <sub>b.txt:355-357</sub>
- [ ] **B061** Data retention, deletion, export and correction (data-subject rights) <sub>b.txt:468; master.txt:106</sub>
- [ ] **B062** Backups and restore <sub>master.txt:102, 106</sub>
- [ ] **P015** Medical history + current medications (doctor or self) <sub>PLAN.md 1c</sub>
- [ ] **P031** Encrypted cloud backup (FIN+PIN → PBKDF2 → AES-GCM, client-side), auto 2s after change; restore on reinstall, server lockout <sub>PLAN.md 1c</sub>

### #4 — Landing, vizual sistem, i18n, messenger qabığı, admin təməli (60)

- [ ] **A079** Multilingual interface from day one <sub>531, 689</sub>
- [ ] **A080** Azerbaijani language support <sub>676</sub>
- [ ] **A081** No unproven accuracy or cancer-prevention claims in product copy <sub>536, 583, 760, 767, 862</sub>
- [ ] **B063** Design tokens: canvas #f8f9fb, white, navy #0b3558, blue #006bff, slate #476788, border #d4e0ed, input #f0f3f8, cyan #0099ff <sub>master.txt:64; DESIGN (4).md:10-25</sub>
- [ ] **B064** Typography Manrope/Inter fallback for Gilroy; 8px spacing; 8px buttons and inputs; 16–24px cards; 1200px max width <sub>master.txt:64; DESIGN (4).md:29-106, 118</sub>
- [ ] **B065** Blue-tinted three-layer shadows (no black shadows) <sub>master.txt:64; DESIGN (4).md:108-114, 198, 216-220</sub>
- [ ] **B066** No green primary controls; red/amber only for meaningful warnings <sub>master.txt:64</sub>
- [ ] **B067** All text in navy/slate, never pure #000 <sub>DESIGN (4).md:188, 197</sub>
- [ ] **B068** Flat backgrounds (no gradients) outside the scoped editorial radial wash <sub>DESIGN (4).md:203; master.txt:197</sub>
- [ ] **B069** Primary CTA button (blue fill, 18/600, 8px radius) <sub>DESIGN (4).md:125-128</sub>
- [ ] **B070** Dark CTA button (navy) with spacing rule vs blue CTA <sub>DESIGN (4).md:130-133, 204</sub>
- [ ] **B071** Ghost text link component <sub>DESIGN (4).md:135-138</sub>
- [ ] **B072** Outlined white button for the dark hero <sub>DESIGN (4).md:140-143</sub>
- [ ] **B073** Elevated product card with decorative magenta/cyan blob (blobs decorative only) <sub>DESIGN (4).md:150-153, 193, 199</sub>
- [ ] **B074** Feature accordion item (active/inactive states, chevron, hairline) <sub>DESIGN (4).md:155-158</sub>
- [ ] **B075** Pill badge component (info colour, not used for CTAs) <sub>DESIGN (4).md:160-163, 202</sub>
- [ ] **B076** Trust/partner logo strip: real authorized partners only (no invented endorsements) <sub>DESIGN (4).md:165-168; DESIGN (2).md:129-132; master.txt:70</sub>
- [ ] **B077** Section header block (centered H2 + subtext + optional CTA) <sub>DESIGN (4).md:175-178</sub>
- [ ] **B078** Footer with link columns <sub>DESIGN (4).md:180-183; master.txt:70</sub>
- [ ] **B079** 64px sticky top navigation (logo left, menu center, CTA right) <sub>DESIGN (4).md:228; master.txt:70; DESIGN (2).md:134-137</sub>
- [ ] **B080** Line-style icons, 1.5–2px stroke, navy/blue <sub>DESIGN (4).md:224</sub>
- [ ] **B081** Two-column feature blocks alternating text/product mockup <sub>DESIGN (4).md:226-228</sub>
- [ ] **B082** Hero scene 1: human and robotic fingers meet on dark navy, blue light pulse at contact; licensed or original imagery, no watermark removal <sub>master.txt:65-67, 204-207</sub>
- [ ] **B083** Hero scene 2: holographic anatomy transition (image(3).webp reference) <sub>master.txt:68-70, 205</sub>
- [ ] **B084** Hero is scroll-scrubbed, never autoplays over navigation, with a poster image <sub>master.txt:70, 208</sub>
- [ ] **B085** Hero keyboard alternative, prefers-reduced-motion support, responsive/optimized asset <sub>master.txt:70, 200, 208</sub>
- [ ] **B086** Dark hero is the only exception to the light system <sub>master.txt:70, 194</sub>
- [ ] **B087** Landing section: product intro <sub>master.txt:70</sub>
- [ ] **B088** Landing sections: messenger, family, dialysis, doctor and modules showcases <sub>master.txt:70</sub>
- [ ] **B089** Landing section: security/privacy <sub>master.txt:70</sub>
- [ ] **B090** Landing section: plans (no invented prices) <sub>master.txt:70, 96</sub>
- [ ] **B091** Landing sections: FAQ and final CTA <sub>master.txt:70</sub>
- [ ] **B092** Landing copy must not claim "world first", "unique patent", universal risk prediction or invented endorsements <sub>b.txt:305, 360; master.txt:70, 99</sub>
- [ ] **B093** Oevra editorial sections scoped to .editorial-section: Inter 300 headlines 45–90px, Space Grotesk/Inter 15–16px support text <sub>master.txt:192-196, 202</sub>
- [ ] **B094** Editorial layout: white canvas, optional soft blue radial wash, 75px section gaps, 30px card padding, 23px spacing, 15px radii, 22.5px outlined CTA <sub>master.txt:197-198</sub>
- [ ] **B095** Editorial elements: 1px hairlines, no shadows, uppercase 12px labels, 60–80px inline photo accents, numbered 01/02/03 rows, offset images <sub>master.txt:199</sub>
- [ ] **B096** No Oevra olive as brand/action colour; no white text on pale gradients; editorial styles must not override chat, forms or shadcn tokens <sub>master.txt:194, 200, 202</sub>
- [ ] **B097** Add the Oevra reference to design docs and the D04 acceptance checklist; desktop/mobile screenshots; check blue CTA consistency <sub>master.txt:202</sub>
- [ ] **B098** DESIGN (2) dark/violet "Healthy Together" style is not the brand: no violet/pink ribbon, pill buttons or 42px cards in the product (blue system wins) <sub>DESIGN (2).md:8-19, 144-147; master.txt:64, 194</sub>
- [ ] **B099** Optional landing components from DESIGN (2): vivid accent section (max one per page, in blue) and card carousel with arrow buttons <sub>DESIGN (2).md:124-127, 149-157</sub>
- [ ] **B100** Testimonial/review cards with star ratings only with real, consented reviews <sub>DESIGN (2).md:114-122; master.txt:70</sub>
- [ ] **B101** AZ/EN i18n across the UI <sub>master.txt:77, 102, 188</sub>
- [ ] **B102** Reusable shared design system/components <sub>master.txt:85, 102</sub>
- [ ] **B103** Patient home is messenger-first, not a complex dashboard <sub>master.txt:73</sub>
- [ ] **B104** Messenger desktop layout: sidebar plus conversation <sub>master.txt:73</sub>
- [ ] **B105** Messenger mobile: full-screen chat with bottom nav (AI Çat, Sağlamlıq, Ailəm, Profil) <sub>master.txt:73</sub>
- [ ] **B106** Chat styling: navy header, white AI bubbles, #dbeaff user bubbles, blue send button, status marks; original branding, no WhatsApp assets <sub>master.txt:72-73</sub>
- [ ] **B107** Messenger quick-action chips: dialysis, blood pressure, labs, medications, my doctor <sub>master.txt:75</sub>
- [ ] **B108** Floating help/chat widget (bottom-right, dismissable tooltip) for public pages <sub>DESIGN (2).md:139-142</sub>
- [ ] **B109** shadcn/ui admin foundation integrated with Vite/TS/Tailwind; no blind dependency upgrades; shared tokens; accessible focus <sub>master.txt:80</sub>
- [ ] **B110** Admin components: Sidebar, Button, Card, Data Table, Dialog, Sheet, Dropdown, Tabs, Form, Input, Select, Badge, Alert, Toast/Sonner, Skeleton, Charts <sub>master.txt:81</sub>
- [ ] **B111** Admin overview page <sub>master.txt:82</sub>
- [ ] **B112** Admin system configuration page <sub>master.txt:82</sub>
- [ ] **B113** Admin tables: search, filters, sorting, pagination <sub>master.txt:83</sub>
- [ ] **B114** Admin: responsive nav, form validation, loading/empty/error states, confirmation dialogs for destructive actions <sub>master.txt:83</sub>
- [ ] **B115** Consistent blue primary actions; clinical alert colours stay semantic <sub>master.txt:85</sub>
- [ ] **P002** Font size 3 levels + high contrast, remembered <sub>PLAN.md 1</sub>
- [ ] **P028** PWA install (Android/iPhone), offline shell, medical API not cached <sub>PLAN.md 1c</sub>
- [ ] **P029** Messenger chat UI (now WhatsApp-style; master prompt: blue messenger) <sub>PLAN.md 1c</sub>
- [ ] **P038** Scroll-scrubbed hero video (human/robot hands) <sub>d4463c3</sub>

## Gün 3 — 6 dekabr

### #5 — Ailə hesabları və abunə (15)

- [ ] **B116** Family relationship invitations <sub>master.txt:88, 96</sub>
- [ ] **B117** Family dashboard <sub>master.txt:96</sub>
- [ ] **B118** Authorized family profiles and profile switching in messenger <sub>master.txt:75, 96</sub>
- [ ] **B119** Family view of alerts for authorized members <sub>master.txt:96</sub>
- [ ] **B120** Shared family calendar <sub>master.txt:96</sub>
- [ ] **B121** Shared family documents <sub>master.txt:96</sub>
- [ ] **B122** Proxy/representative and family-member data-sharing consent <sub>b.txt:523</sub>
- [ ] **B123** Plans: individual, family, professional, clinic with configurable entitlements <sub>master.txt:96</sub>
- [ ] **B124** Trial, renewal and cancellation <sub>master.txt:96</sub>
- [ ] **B125** Billing history <sub>master.txt:96</sub>
- [ ] **B126** Sandbox payment only <sub>master.txt:96, 188</sub>
- [ ] **B127** Subscription never grants access to another person's records <sub>master.txt:96</sub>
- [ ] **B128** No invented prices <sub>master.txt:96</sub>
- [ ] **B129** Admin subscriptions and entitlement management page <sub>master.txt:82, 131</sub>
- [ ] **P007** Monthly/annual family subscription demo (no payment, prices from owner) <sub>PLAN.md 1b</sub>

### #6 — Dializ / gündəlik monitorinq API (18)

- [ ] **A082** Patient daily entry of blood pressure <sub>1327, 1395, 1935</sub>
- [ ] **A083** Patient daily entry of heart rate / pulse <sub>1396, 1936</sub>
- [ ] **A084** Patient daily entry of blood glucose <sub>1397, 1937</sub>
- [ ] **A085** Patient daily entry of weight <sub>1398, 1938</sub>
- [ ] **A086** Patient daily entry of body temperature <sub>1399, 1939</sub>
- [ ] **A087** Dialysis metrics and dialysis session history <sub>1400, 1942</sub>
- [ ] **A088** Pain level entry <sub>1401, 1940</sub>
- [ ] **A089** Symptom and "how I feel" entry <sub>1402-1403, 1941</sub>
- [ ] **A090** Multiple readings per day (morning and evening) <sub>1404</sub>
- [ ] **A091** Observations API (POST /observations) storing readings by date <sub>1943, 2290, 2406</sub>
- [ ] **A092** Device-sourced readings kept distinct from patient-entered readings <sub>1944, 2317</sub>
- [ ] **B130** Dialysis session entry by patient or authorized caregiver <sub>master.txt:90</sub>
- [ ] **B131** Session fields: date/time, pre/post weight, BP, pulse, measured fluid removal, duration, symptoms, notes, source, units <sub>master.txt:90</sub>
- [ ] **B132** Server-side input validation <sub>master.txt:90, 135</sub>
- [ ] **B133** Edit history preserved; audit of dialysis changes <sub>master.txt:90, 135</sub>
- [ ] **B134** Mock device import (no real device integration) <sub>master.txt:90, 135</sub>
- [ ] **B135** No dialysis machine/device control <sub>master.txt:90, 77</sub>
- [ ] **B136** Weight difference is never treated as confirmed fluid removal <sub>master.txt:76</sub>

### #7 — Dializ / monitorinq interfeysi və qrafiklər (8)

- [ ] **A093** Doctor-facing time-series charts of daily metrics <sub>1943</sub>
- [ ] **A094** Compare readings over time and highlight changes to the doctor <sub>1405-1407</sub>
- [ ] **B137** Dialysis entry via chat: AI extracts values, shows preview, patient confirms before saving <sub>master.txt:76, 139</sub>
- [ ] **B138** Manual dialysis entry form <sub>master.txt:90, 139</sub>
- [ ] **B139** Dialysis trend charts <sub>master.txt:90, 139</sub>
- [ ] **B140** Charts show missing data and review status <sub>master.txt:90</sub>
- [ ] **B141** Mobile-optimized dialysis UI <sub>master.txt:139</sub>
- [ ] **P003** Add family member with dialysis; daily dialysis result form <sub>PLAN.md 1</sub>

## Gün 4 — 7 dekabr

### #8 — Klinik xəbərdarlıq mühərriki və dərman təhlükəsizliyi (26)

- [ ] **A095** Per-patient alert thresholds set by the doctor <sub>1408, 1946</sub>
- [ ] **A096** Out-of-threshold reading alert to doctor <sub>1407, 1950</sub>
- [ ] **A097** Emergency-sign detection that routes to emergency care, not just a normal notification <sub>1408, 1479</sub>
- [ ] **A098** Drug-allergy check on new prescription <sub>1342, 1346, 1917</sub>
- [ ] **A099** Prior adverse-reaction check <sub>1347, 1918</sub>
- [ ] **A100** Drug-drug interaction check <sub>1348, 1920</sub>
- [ ] **A101** Dose and usage-rule / dose-limit check <sub>1349, 1922</sub>
- [ ] **A102** Age and renal/hepatic function check <sub>1350, 1923</sub>
- [ ] **A103** Disease contraindication check <sub>1351, 1921</sub>
- [ ] **A104** Pregnancy and other clinical-state check <sub>1924</sub>
- [ ] **A105** Check against medications prescribed by other specialists / currently taken <sub>1338, 1352, 1919</sub>
- [ ] **A106** Drug data from official, updatable drug databases, showing source and update date <sub>1353, 1477</sub>
- [ ] **A107** Alert severity levels: low (info), medium (extra review), high (strong warning), critical (special assessment before approval) <sub>1926-1929</sub>
- [ ] **A108** Every alert shows scientific source, date and limitations <sub>1482, 1930, 2367</sub>
- [ ] **A109** System only warns; prescribing decision stays with the doctor <sub>1343, 2367</sub>
- [ ] **B142** Deterministic, versioned, clinician-approved patient-specific rules, separate from the LLM <sub>master.txt:92, 143</sub>
- [ ] **B143** Alerts record reason, rule version, severity, status and provenance <sub>master.txt:92</sub>
- [ ] **B144** Alert acknowledgement <sub>master.txt:92, 186</sub>
- [ ] **B145** Never invent clinical thresholds <sub>master.txt:92; b.txt:885</sub>
- [ ] **B146** Demo rules disabled in real use <sub>master.txt:92</sub>
- [ ] **B147** Emergency symptoms direct to urgent care immediately, not wait for chat <sub>master.txt:92; b.txt:828</sub>
- [ ] **B148** Clinical rule safety tests <sub>master.txt:143, 184</sub>
- [ ] **B149** Medication/allergy safety checks (prescription drafts vs recorded allergies) <sub>master.txt:100; b.txt:767</sub>
- [ ] **P004** Rule-based dialysis alerts (weight gain, BP, pulse, feeling) — DEMO thresholds; big alert box on family screen <sub>PLAN.md 1</sub>
- [ ] **P013** Dialysis alarm "what it may cause if it persists" + "show scientific basis" <sub>PLAN.md 1c</sub>
- [ ] **P016** Prescription check: drug → active substance → openFDA/DailyMed label × history/age/meds → note to doctor with verbatim quote; AZ drug registry mapping <sub>PLAN.md 1c</sub>

### #9 — Həkim paneli və FİN axtarışı (33)

- [ ] **A110** Doctor dashboard (main clinical workspace) <sub>55, 198, 1591</sub>
- [ ] **A111** Dashboard section: My patients <sub>1593</sub>
- [ ] **A112** Dashboard section: Add new patient <sub>1594</sub>
- [ ] **A113** Dashboard section: Appointment schedule <sub>1595</sub>
- [ ] **A114** Dashboard section: Exam history <sub>1596</sub>
- [ ] **A115** Dashboard section: Lab results <sub>1597</sub>
- [ ] **A116** Dashboard section: Previous prescriptions <sub>1598</sub>
- [ ] **A117** Dashboard section: Medication safety <sub>1599</sub>
- [ ] **A118** Dashboard section: AI recommendations <sub>1600</sub>
- [ ] **A119** Dashboard section: Permitted access to psychological observations <sub>1601</sub>
- [ ] **A120** Dashboard section: Scientific sources <sub>1602</sub>
- [ ] **A121** Dashboard section: Medical reports <sub>1603</sub>
- [ ] **A122** Doctor opens a patient by FIN only after identity and access-right verification <sub>1333, 1605-1606</sub>
- [ ] **A123** Patient medical-alert banner (allergy, out-of-range lab, BP trend, active meds, shared psych history) <sub>1336-1340, 1608-1613</sub>
- [ ] **A124** Patient risk report with recommended screening directions for the doctor <sub>55, 177</sub>
- [ ] **A125** Doctor can monitor the treatment process <sub>2177</sub>
- [ ] **A126** Integration into the doctor's clinical workflow <sub>471</sub>
- [ ] **A127** Doctor records exams, diagnoses and notes on the platform <sub>1545, 2312-2313</sub>
- [ ] **B150** Verified clinician FIN lookup; server checks consent and purpose before revealing records <sub>master.txt:94, 153</sub>
- [ ] **B151** Patient timeline <sub>master.txt:94</sub>
- [ ] **B152** Doctor view of dialysis sessions, lab results and trends <sub>master.txt:94</sub>
- [ ] **B153** Clinician notes <sub>master.txt:94, 153</sub>
- [ ] **B154** Doctor view of alerts <sub>master.txt:94</sub>
- [ ] **B155** Patient-specific threshold/rule configuration by clinician <sub>master.txt:94, 153</sub>
- [ ] **B156** AI summary with uncertainty and evidence <sub>master.txt:94</sub>
- [ ] **B157** Doctor dashboard: risk summary, missing data, sources and review workflow <sub>b.txt:781-782, 487</sub>
- [ ] **B158** Doctor confirms, modifies or rejects AI/risk output; follow-up plan set by the doctor <sub>b.txt:825-826</sub>
- [ ] **B159** Clinician clinical report: symptoms, labs, risk factors, possible directions, references, limitations <sub>b.txt:823-824, 930</sub>
- [ ] **B160** Doctor panel shows evidence, model version, uncertainty and missing data <sub>b.txt:85, 116</sub>
- [ ] **B161** Doctor interface with detailed reasoning and sources; patient interface in plain language <sub>b.txt:882-884</sub>
- [ ] **B162** Psychosocial support need surfaced to the doctor <sub>b.txt:372</sub>
- [ ] **P005** Doctor finds patient by FIN and sees history <sub>PLAN.md 1</sub>
- [ ] **P009** Doctor summary: current physical + psychological state, problem history with dates <sub>PLAN.md 1b</sub>

### #24 — Pasiyent mobil tətbiqi (React Native) (1)

- [ ] **A301** React Native patient mobile app <sub>2001, 2239</sub>

## Gün 5 — 8 dekabr

### #10 — Bildirişlər, xatırlatmalar, izləmə (21)

- [ ] **A128** Medication reminder notifications at prescribed times <sub>1438, 1532, 1962</sub>
- [ ] **A129** Daily medication task list per prescription (name, time, dose, duration) <sub>1427-1434, 1956-1961</sub>
- [ ] **A130** "I took it" confirmation button with automatic timestamp <sub>1439-1440, 1967-1970</sub>
- [ ] **A131** Missed doses listed separately <sub>1441, 1964</sub>
- [ ] **A132** Patient can report reason for delay or missed dose; delay duration and note stored <sub>1442, 1965, 1971-1972</sub>
- [ ] **A133** Adherence report for the doctor <sub>1443</sub>
- [ ] **A134** Self-confirmation must not be presented as proof the drug was taken <sub>1444, 1974</sub>
- [ ] **A135** Notification: measurement due <sub>1949</sub>
- [ ] **A136** Notification: several measurements missed <sub>1951</sub>
- [ ] **A137** Notification: new lab result available <sub>1952</sub>
- [ ] **A138** Notification: follow-up exam approaching <sub>1953</sub>
- [ ] **A139** Appointment confirmation notifications to both parties <sub>1799</sub>
- [ ] **A140** Clinical Notification Engine for doctor and patient notifications <sub>1467, 2026</sub>
- [ ] **B163** Notify authorized patient, family and doctor of alerts <sub>master.txt:92, 186</sub>
- [ ] **B164** Alert follow-up workflow <sub>master.txt:92, 157</sub>
- [ ] **B165** In-app notifications <sub>master.txt:157</sub>
- [ ] **B166** SMS and push sandbox <sub>master.txt:157</sub>
- [ ] **B167** Reminders (incl. family reminders) <sub>master.txt:96</sub>
- [ ] **B168** Admin notification settings page <sub>master.txt:82</sub>
- [ ] **B169** Risk-appropriate next step, referral and follow-up tracking <sub>b.txt:353, 116</sub>
- [ ] **P014** Relatives (FIN + phone) auto-notified in-app on red alert; SMS/WhatsApp provider later <sub>PLAN.md 1c</sub>

### #11 — Ailə ağacı, genetika, laboratoriya (37)

- [ ] **A141** Family health tree spanning 3-4+ generations <sub>7, 50, 962</sub>
- [ ] **A142** Family tree data: 1st/2nd-degree relatives, relationships, cancer type, age at diagnosis, recurring diseases, prior genetic tests <sub>956-961, 2468-2469</sub>
- [ ] **A143** Family-history caveat: family occurrence does not prove heritability <sub>963</sub>
- [ ] **A144** Genetic data: pathogenic variants (BRCA1/2 etc.), polygenic risk scores, structured test results <sub>947-951, 2470</sub>
- [ ] **A145** Gene and variant linkage across family members <sub>952, 1098</sub>
- [ ] **A146** Flag cases needing clinical genetic counseling <sub>192, 953</sub>
- [ ] **A147** Lab results store test name, value, unit, reference range, collected/confirmed dates, source lab, status (preliminary/confirmed/amended) <sub>1100, 1382-1390</sub>
- [ ] **A148** Lab trend comparison over time, biomarker tracking and anomaly detection <sub>52, 166</sub>
- [ ] **A149** Lab ingest via lab system API <sub>1377, 1980</sub>
- [ ] **A150** Lab ingest via official electronic lab documents <sub>1379, 1981-1982</sub>
- [ ] **A151** Lab result verification by the lab's digital signature <sub>1380</sub>
- [ ] **A152** Lab results never altered; AI interpretation shown separately <sub>1391, 1984, 2318</sub>
- [ ] **A153** No automatic linking of every lab value to cancer risk; tumor markers only when indicated <sub>857, 972-973</sub>
- [ ] **A154** Laboratory portal/role that pushes official results <sub>1452-1453, 1549</sub>
- [ ] **A155** Patient can track own lab results <sub>2166</sub>
- [ ] **A185** Genetic AI inherited-disease risk module <sub>185, 628-629, 928, 1993</sub>
- [ ] **B170** Family pedigree of ≥3 generations, maternal/paternal lines (P0) <sub>b.txt:65, 414, 482, 764</sub>
- [ ] **B171** Pedigree fields: relationship degree, disease type, age at diagnosis <sub>b.txt:65, 414, 482; master.txt:99</sub>
- [ ] **B172** Hereditary risk signals from family history (signal only) <sub>b.txt:77, 129</sub>
- [ ] **B173** Must not infer a definite genetic mutation from family history <sub>b.txt:78</sub>
- [ ] **B174** Restricted-access genetic records <sub>master.txt:99</sub>
- [ ] **B175** Germline vs somatic results kept separate (hereditary module uses germline only) <sub>b.txt:88-89</sub>
- [ ] **B176** Genetic factor fields: BRCA1, BRCA2, TP53, APC, MLH1, MSH2 and other clinically significant variants <sub>b.txt:415</sub>
- [ ] **B177** VUS never displayed as pathogenic <sub>b.txt:90</sub>
- [ ] **B178** Variant interpretation only from reliable sources (e.g. ClinVar) with expert supervision <sub>b.txt:90, 869</sub>
- [ ] **B179** Genomic module: VCF/variant report parsing (P2) <sub>b.txt:790-791</sub>
- [ ] **B180** Lab PDF upload <sub>b.txt:484, 532, 770; master.txt:99</sub>
- [ ] **B181** OCR/extraction of value, unit, reference range, date and source <sub>b.txt:451, 484, 770, 954</sub>
- [ ] **B182** Extraction confirmation before saving; manual review <sub>master.txt:99; b.txt:533</sub>
- [ ] **B183** Unit and reference-range validation <sub>b.txt:770</sub>
- [ ] **B184** Lab trends over time; compare results to dates and reference ranges <sub>b.txt:79, 201, 850; master.txt:161</sub>
- [ ] **B185** Lab provenance tracking <sub>master.txt:99</sub>
- [ ] **B186** Partner laboratory structured data exchange with quality checks (P1) <sub>b.txt:117-119, 535, 785</sub>
- [ ] **B187** Laboratory user interface/portal <sub>b.txt:47, 428</sub>
- [ ] **B188** Must not diagnose or rule out cancer from routine blood tests <sub>b.txt:80</sub>
- [ ] **P012** Image (describe only) and PDF (verbatim values) input with user confirmation <sub>PLAN.md 1c</sub>
- [ ] **P037** Lab report upload with confirmation + source lab; clinician evidence accept/reject decisions <sub>cc97fe8</sub>

### #17 — Mütəxəssis kataloqu, diplom yoxlaması, bron ödənişi (26)

- [ ] **A235** Specialist directory of verified doctors, psychologists and psychotherapists <sub>1534, 1720, 2403</sub>
- [ ] **A236** Directory filter: specialty <sub>1722</sub>
- [ ] **A237** Directory filter: city/district <sub>1723</sub>
- [ ] **A238** Directory filter: clinic <sub>1724</sub>
- [ ] **A239** Directory filter: working hours <sub>1725</sub>
- [ ] **A240** Directory filter: online vs in-person <sub>1726</sub>
- [ ] **A241** Directory filter: experience <sub>1727</sub>
- [ ] **A242** Directory filter: language <sub>1728</sub>
- [ ] **A243** Directory filter: consultation price <sub>1729</sub>
- [ ] **A244** Directory filter: available slots <sub>1730</sub>
- [ ] **A245** Patient reviews of specialists <sub>1731</sub>
- [ ] **A246** Specialist profile: name, official status, specialty, education/qualification, clinic, address, official phone, hours, price, online/offline, booking, service areas <sub>1733-1745</sub>
- [ ] **A247** Profile approved only after diploma/license/registry verification <sub>1746-1747, 2435</sub>
- [ ] **A248** Credential statuses: under review, verified, suspended <sub>1749-1752, 2287</sub>
- [ ] **A249** Only verified specialists are bookable <sub>1753</sub>
- [ ] **A250** Credential verification via state registry or authorized bodies <sub>2194</sub>
- [ ] **A251** Specialist-set first-session pricing: free, discounted or paid, with duration and scope shown <sub>1757-1763</sub>
- [ ] **A252** Booking payment step before confirmation <sub>1789, 2375</sub>
- [ ] **A253** Clinic administrator and medical-facility manager roles <sub>1551-1552</sub>
- [ ] **B252** Specialist directory <sub>master.txt:100</sub>
- [ ] **B253** Clinician verification (verified doctors) <sub>master.txt:88, 94</sub>
- [ ] **B254** Admin verified-doctors page <sub>master.txt:82</sub>
- [ ] **B255** Admin clinics page <sub>master.txt:82</sub>
- [ ] **B256** Specialist referral suggestion linked to directory (which specialist and why) <sub>b.txt:822, 851</sub>
- [ ] **P025** Doctor/psychologist catalogue (feed, profile, works grid, public/private, online/offline, hours, hospital); no paid ranking; rating only from attended patients <sub>PLAN.md 1c</sub>
- [ ] **P026** AI-generated work rejected (C2PA/IPTC/generator check + specialist attestation) <sub>PLAN.md 1c</sub>

### #21 — Tədqiqat paneli və populyasiya analitikası (4)

- [ ] **A302** Researcher portal/role with access to anonymized or pseudonymized research data <sub>707, 1088, 1553</sub>
- [ ] **B285** Researcher/research panel interface <sub>b.txt:47, 120-122, 428, 811</sub>
- [ ] **B286** Consented, anonymized/pseudonymized research datasets with ethics approval (P2) <sub>b.txt:122, 470, 793-794</sub>
- [ ] **B287** Aggregated population-level analytics for health authorities <sub>b.txt:123-125</sub>

## Gün 6 — 9 dekabr

### #12 — Psixologiya və xroniki xəstəlik modulları (60)

- [ ] **A156** Psychologist/psychotherapist dashboard: patient list, schedule, first and repeat sessions <sub>1628-1634</sub>
- [ ] **A157** Session notes and psychological assessments <sub>1634-1635</sub>
- [ ] **A158** AI-prepared pre-session summary for the psychologist <sub>1637</sub>
- [ ] **A159** Session attendance history <sub>1638</sub>
- [ ] **A160** Homework assigned to patients <sub>1639, 2340</sub>
- [ ] **A161** Consent-based view of other medical data for the psychologist <sub>1636</sub>
- [ ] **A162** Psych note tiers: private clinical notes, patient-shared summary, safety info for doctors, patient-permitted shares <sub>1643-1646, 1774, 2346</sub>
- [ ] **A163** Psych record data: prior consults, emotional/behavior changes, sleep/stress, prior assessments, mental-health-affecting meds, treatment attitude <sub>1360-1366</sub>
- [ ] **A164** AI reminds clinicians of prior psych info and surfaces relevant research <sub>1368-1369</sub>
- [ ] **A165** AI shows possible links between physical and psychological state <sub>1370</sub>
- [ ] **A166** AI alerts the specialist to risky psychological changes <sub>1371</sub>
- [ ] **A167** AI psychological intake questionnaire (need, concern, duration, impact, sleep/emotion, safety, current care) <sub>1662-1669, 2332-2333, 2411</sub>
- [ ] **A168** Adaptive, staged intake questions; patient may skip any question <sub>1670-1671</sub>
- [ ] **A169** Patient explicitly opts in before AI support chat starts <sub>2331</sub>
- [ ] **A170** AI intake analysis: main concern, emotional summary, general evidence-based info, specialist suggestion, follow-up <sub>1673-1678</sub>
- [ ] **A171** Evidence-based self-help techniques <sub>2334</sub>
- [ ] **A172** AI intake is not a diagnosis or a full therapy session <sub>1679, 2196, 2343</sub>
- [ ] **A173** Family-problems AI support section (spouse, parent-child, communication, divorce, parenting, conflict) <sub>1681-1689</sub>
- [ ] **A174** Referral to individual, family or couples psychologist, or mental-health doctor <sub>1690-1695, 2341</sub>
- [ ] **A175** Per-participant consent and confidentiality for family therapy <sub>1696, 2347</sub>
- [ ] **A176** No automatic joint family session when violence or coercion is suspected; safety assessment first <sub>1697</sub>
- [ ] **A177** Voluntary pregnancy psychological support; pregnancy never framed as illness <sub>1699-1707, 2348</sub>
- [ ] **A178** Continuous psych service: psychologist selection and initial intake <sub>2337</sub>
- [ ] **A179** Consent-based daily emotional-state tracking <sub>2339</sub>
- [ ] **A180** Psych session history in patient profile (first/repeat, date, specialist, status, shared summary, next visit) <sub>1765-1773</sub>
- [ ] **A181** Psychologist cannot prescribe medication; prescribing reserved to an authorized doctor such as a psychiatrist <sub>1511, 1903, 2193</sub>
- [ ] **A182** Cardio AI cardiovascular risk module (future) <sub>186, 626-627, 926, 1991</sub>
- [ ] **A183** Metabolic AI diabetes/metabolic risk module (future) <sub>187, 630-631, 927, 1992</sub>
- [ ] **A184** Neuro AI neurological risk module (future) <sub>188, 632-633, 929, 1994</sub>
- [ ] **B189** Standalone screening: depression <sub>b.txt:363, 892</sub>
- [ ] **B190** Standalone screening: anxiety and stress <sub>b.txt:364, 889, 891</sub>
- [ ] **B191** Standalone screening: wellbeing and quality of life <sub>b.txt:365</sub>
- [ ] **B192** Health anxiety / uncertainty-coping need identification <sub>b.txt:366</sub>
- [ ] **B193** Sleep problems and long-term fatigue/daily-function screening <sub>b.txt:890, 893</sub>
- [ ] **B194** Specialist referral from psych results <sub>b.txt:367, 779</sub>
- [ ] **B195** Crisis/self-harm safety protocol and crisis referral <sub>b.txt:367, 896; master.txt:99</sub>
- [ ] **B196** Integrated psychosocial profile linking sleep, activity, nutrition, behaviour <sub>b.txt:369</sub>
- [ ] **B197** Emotional burden of chronic disease assessment <sub>b.txt:370, 894</sub>
- [ ] **B198** Adherence-affecting social/psychological factors <sub>b.txt:371</sub>
- [ ] **B199** PHQ-9/GAD-7/WHO-5 only after AZ translation, psychometric validation and licensing <sub>b.txt:374, 407, 676, 895</sub>
- [ ] **B200** Psych results stored separately with separate access <sub>b.txt:375; master.txt:99</sub>
- [ ] **B201** Psych symptoms never presented as cause/evidence of cancer or physical disease <sub>b.txt:84, 347, 375</sub>
- [ ] **B202** No automatic psychiatric diagnosis (screening ≠ diagnosis) <sub>b.txt:408, 755, 896</sub>
- [ ] **B203** Chronic tracking templates: hypertension <sub>master.txt:99, 165</sub>
- [ ] **B204** Chronic tracking templates: diabetes <sub>master.txt:99, 165</sub>
- [ ] **B205** Chronic tracking templates: cardiac and other chronic conditions <sub>master.txt:99, 165</sub>
- [ ] **B206** Extensible modules: oncology, respiratory, liver, neurology, preventive <sub>master.txt:99; b.txt:381-412</sub>
- [ ] **B207** Extensible specialty modules: endocrinology (thyroid), gastroenterology, immunology/allergy <sub>b.txt:915-924</sub>
- [ ] **P006** Support & training content: pregnancy, new mother, first aid (WHO/NHS/UNICEF) + verified official videos with subtitle language <sub>PLAN.md 1b</sub>
- [ ] **P008** PHQ-4 mood check every 2 weeks <sub>PLAN.md 1b</sub>
- [ ] **P018** Digital psychologist: text + voice (az-AZ STT, Gemini TTS), one question at a time, MI/CBT/WHO parenting; evidence analysis for child-impact questions <sub>PLAN.md 1c</sub>
- [ ] **P019** Safety keywords (child abuse/self-harm) → 116 111 / 102 / 103 independent of AI <sub>PLAN.md 1c</sub>
- [ ] **P020** Child drawing/photo: description only, explicit no-diagnosis <sub>PLAN.md 1c</sub>
- [ ] **P021** Session transcript + SOAP-like summary; real psychologist sees with consent via FIN <sub>PLAN.md 1c</sub>
- [ ] **P022** Psychology intake (mother, father, siblings, partner, environment, life events) <sub>PLAN.md 1c</sub>
- [ ] **P023** Family psychologist: separate sessions per member, shared summaries merged into family picture <sub>PLAN.md 1c</sub>
- [ ] **P024** Specialist treatment plan (methods, frequency, goal) from assistant notes <sub>PLAN.md 1c</sub>
- [ ] **P033** Life decisions coaching (students, career choice): MI, decision balance, ACT, Holland, SDT, family systems <sub>PLAN.md 1c</sub>
- [ ] **P035** Camera with consent: neutral nonverbal description, no emotion label/identity/storage; needs clinical review, EU AI Act limits <sub>PLAN.md 1c</sub>
- [ ] **P036** Coach mode: field research, 7-day try-out plan, free legal books (Open Library), verified internship/course links, YouTube/Google links <sub>PLAN.md 1c</sub>

### #13 — Görüş, e-resept, FHIR, dövlət sandbox (41)

- [ ] **A186** Appointment booking: patient views free slots and books <sub>1533, 1778, 1794-1798, 2404-2405</sub>
- [ ] **A187** Specialist manages own work schedule <sub>1779, 2371</sub>
- [ ] **A188** Unified calendar combining all channels (online, phone, walk-in) <sub>1506, 1782-1784</sub>
- [ ] **A189** Integration with clinic's existing booking system <sub>1785, 2372</sub>
- [ ] **A190** Phone or walk-in bookings entered into the calendar immediately <sub>1786</sub>
- [ ] **A191** Manual blocking of offline-booked slots by doctor or clinic staff <sub>1787, 2379</sub>
- [ ] **A192** Temporary slot hold during online booking <sub>1788, 1797, 2374</sub>
- [ ] **A193** Hold expires and slot is released if payment or confirmation lapses <sub>1789</sub>
- [ ] **A194** No double booking: one confirmed booking per specialist per interval, enforced by PostgreSQL transaction and unique constraint <sub>1790-1791, 2378</sub>
- [ ] **A195** Cancellation reopens the slot <sub>2377</sub>
- [ ] **A196** Appointment statuses: free, tentative hold, confirmed, cancelled by patient, cancelled by specialist, completed, no-show <sub>1800, 1803-1809</sub>
- [ ] **A197** Offer to book the next session after completion <sub>1801</sub>
- [ ] **A198** Online or in-person appointment types <sub>1726, 2338, 2437</sub>
- [ ] **A199** Multi-specialist appointment history in patient profile <sub>1650-1657</sub>
- [ ] **A200** E-prescription creation by doctor in the patient profile <sub>1412, 1847, 2407</sub>
- [ ] **A201** Prescription fields: patient, doctor, drug, active ingredient, dose, regimen, duration, quantity, refill condition, validity, approval data <sub>1849-1859</sub>
- [ ] **A202** Doctor e-signature and legally valid approval of prescription <sub>1414, 1861, 2090, 2353</sub>
- [ ] **A203** Prescription visible in patient profile, with status endpoint <sub>1415, 2167, 2408</sub>
- [ ] **A204** Printable paper prescription with QR code linked to the e-prescription <sub>1889-1899</sub>
- [ ] **A205** Integration with the official e-prescription system instead of a parallel one <sub>1422, 1509, 2192, 2216, 2354</sub>
- [ ] **A206** Government integrations: myGov, TRƏS (Medical Digital Twin), e-Resept, TƏBİB, labs <sub>11, 107, 1510, 2214-2220</sub>
- [ ] **A207** FHIR/API adapter layer with identity, consent and data validation <sub>229, 2221-2222</sub>
- [ ] **A208** Adapter flow: push/pull, verify patient link and source, map FHIR to internal model, dedupe, append to history, audit sync results and errors <sub>2320-2326</sub>
- [ ] **A209** FHIR resources: Patient, Practitioner, Encounter, Observation, DiagnosticReport, Condition, AllergyIntolerance, MedicationRequest, MedicationDispense, Appointment, DocumentReference, Consent, AuditEvent <sub>2327</sub>
- [ ] **A210** FHIR import endpoint (POST /integrations/fhir/import) <sub>2413</sub>
- [ ] **A211** HL7 FHIR lab result transfer <sub>1378, 1979</sub>
- [ ] **A212** Import referrals, instrumental-exam documents and gov e-prescription sync into history <sub>2214, 2308-2310</sub>
- [ ] **A213** FHIR data mapping specification <sub>2422</sub>
- [ ] **A214** Integrate with existing EHR/hospital systems rather than replace them <sub>875, 691</sub>
- [ ] **A215** Each integration requires a separate technical and legal agreement; no assumed API access <sub>2217, 2414</sub>
- [ ] **B208** Appointments <sub>master.txt:100, 169</sub>
- [ ] **B209** Booking widget UI: organizer, date grid, time slots <sub>DESIGN (4).md:170-173</sub>
- [ ] **B210** Medication and allergy records <sub>master.txt:100; b.txt:767</sub>
- [ ] **B211** Clinician-approved prescription drafts <sub>master.txt:100, 169</sub>
- [ ] **B212** FHIR adapter / resource mapping (after official partnership) <sub>master.txt:100; b.txt:442, 787-788</sub>
- [ ] **B213** myGov / TƏBİB / TRƏS sandbox interfaces <sub>master.txt:100, 169</sub>
- [ ] **B214** No live government integration without authorization; never assume API access <sub>master.txt:100; b.txt:181, 214, 461</sub>
- [ ] **B215** Phased integration: PDF upload (MVP) → partner lab/clinic (pilot) → official myGov/TRƏS <sub>b.txt:527-538</sub>
- [ ] **B216** HL7 v2 interface support assessment <sub>b.txt:521</sub>
- [ ] **P017** myGov/TRƏS lab auto-import adapter placeholder (no official API yet) <sub>PLAN.md 1c</sub>
- [ ] **P027** Appointment booking: free slot, demo payment, cancel, post-visit review <sub>PLAN.md 1c</sub>

### #18 — Aptek şəbəkəsi, təchizat, QR, nəzarətli dərmanlar (22)

- [ ] **A254** Pharmacy portal/panel <sub>1548, 2238, 2443</sub>
- [ ] **A255** Pharmacy profiles: name, address, map location, hours, phone/active lines, chain, accepts prescriptions, order channel, supply rules <sub>1815-1824, 2361</sub>
- [ ] **A256** Pharmacy data verified against official documents and real activity <sub>1825</sub>
- [ ] **A257** Pharmacy supplier and warehouse links <sub>1827-1834, 2265</sub>
- [ ] **A258** Patient drug-supply request to a pharmacy when a drug is unavailable <sub>1836-1841, 2363, 2410</sub>
- [ ] **A259** Supply order statuses: REQUESTED, ACCEPTED, IN_TRANSIT, AVAILABLE, REJECTED, CANCELLED, with patient notification <sub>1840-1841, 2364-2365</sub>
- [ ] **A260** Stock shown as available only with real-time pharmacy or supplier confirmation <sub>1843, 2366</sub>
- [ ] **A261** Supply feature is not price comparison <sub>1842</sub> — owner decision 2026-12-19: the public care finder may show and sort by the price each pharmacy confirmed (with its date); the supply request itself stays without prices
- [ ] **A262** Inventory items and supply requests data <sub>2298-2299</sub>
- [ ] **A263** QR code generated after doctor approves prescription <sub>1416, 1863, 2355</sub>
- [ ] **A264** QR carries only an opaque, random, expiring, revocable token; no FIN, diagnosis or drug list <sub>1421, 1870, 2359, 2390</sub>
- [ ] **A265** Pharmacy QR scan: authority check, authenticity and validity check, show drug/dose/quantity <sub>1418-1419, 1872-1877, 2356</sub>
- [ ] **A266** Record dispensed quantity and dispense status (POST /pharmacy/dispenses) <sub>1420, 1878, 2292, 2357, 2409</sub>
- [ ] **A267** Dispense date shown in patient profile <sub>2358</sub>
- [ ] **A268** No-QR fallback: official ID verification, consent, authorized FIN search for latest valid prescription <sub>1880-1886, 2119</sub>
- [ ] **A269** Entering FIN alone must not reveal a patient's prescriptions to pharmacy staff <sub>1887, 1504</sub>
- [ ] **A270** Controlled/psychotropic drugs: prescriber authority check <sub>1905</sub>
- [ ] **A271** Controlled drugs: legal-requirement and validity-period checks <sub>1512, 1906, 1909</sub>
- [ ] **A272** Controlled drugs: legally valid e-signature and digital institution seal (not a stamp image) <sub>1512, 1907-1908, 1912</sub>
- [ ] **A273** Controlled drugs: dispensed quantity, refills and remaining quantity tracked <sub>1910-1911</sub>
- [ ] **A274** Pharmacy chain administrator role <sub>1554</sub>
- [ ] **B257** Pharmacy QR dispensing mock <sub>master.txt:100</sub>

### #22 — Tibbi görüntüləmə (DICOM) təməli (2)

- [ ] **A299** Medical imaging intelligence: validated AI models for X-ray, MRI and CT <sub>168-169</sub>
- [ ] **A300** DICOM image storage and exchange <sub>214, 228, 1081, 2010</sub>

## Gün 7 — 10 dekabr

### #14 — AI assistent, təhlükəsizlik, QA (44)

- [ ] **A216** AI clinical support endpoint (POST /ai/clinical-support) <sub>2412</sub>
- [ ] **A217** AI recommendation structure: observation, patient data used, scientific source, clinical significance, reliability, suggested check, doctor decision <sub>1615-1622</sub>
- [ ] **A218** Doctor can accept, reject or request further investigation of each AI recommendation <sub>1623</sub>
- [ ] **A219** System never changes a treatment plan without doctor approval (human-approval gate before prescription, appointment, notification) <sub>1624, 2076</sub>
- [ ] **A220** AI must not write prescriptions <sub>1475, 2343</sub>
- [ ] **A221** AI crisis safety mode: self-harm, suicide, harm to others, severe crisis, violence, acute change <sub>1709-1715, 2344</sub>
- [ ] **A222** In crisis, stop normal chat and offer urgent human help and emergency channel; AI must not present itself as treatment <sub>1505, 1716, 2344</sub>
- [ ] **A223** Full AI chat transcripts never opened to all doctors <sub>2345</sub>
- [ ] **A224** AI safety tests <sub>2454</sub>
- [ ] **A225** Data-quality and security testing <sub>2458</sub>
- [ ] **A226** API gateway request validation and rate limiting <sub>2253</sub>
- [ ] **A227** Security incident monitoring <sub>1184</sub>
- [ ] **B217** AI provider abstraction <sub>master.txt:102, 173</sub>
- [ ] **B218** Explicit demo mode when the AI provider is unavailable <sub>master.txt:77</sub>
- [ ] **B219** AI identifies itself clearly <sub>master.txt:77</sub>
- [ ] **B220** AI answers in AZ/EN <sub>master.txt:77</sub>
- [ ] **B221** AI uses only authorized context <sub>master.txt:77</sub>
- [ ] **B222** AI expresses uncertainty <sub>master.txt:77; b.txt:455</sub>
- [ ] **B223** Safe escalation and clinician handoff <sub>master.txt:77</sub>
- [ ] **B224** No autonomous diagnosis, prescribing or device control <sub>master.txt:77; b.txt:86, 456</sub>
- [ ] **B225** AI extracts structured observations from chat, asks for missing data, previews, saves only after confirmation <sub>master.txt:76</sub>
- [ ] **B226** Adaptive questions and missing-data identification <sub>b.txt:452</sub>
- [ ] **B227** Plain-language explanation of risk-engine output <sub>b.txt:453, 882</sub>
- [ ] **B228** Detect data-quality, contradiction and uncertainty signals <sub>b.txt:455</sub>
- [ ] **B229** Must not invent clinical risk formulas or diagnostic thresholds <sub>b.txt:62, 459, 885</sub>
- [ ] **B230** Must not give a definitive diagnosis from symptoms or claim certain cancer <sub>b.txt:76, 82</sub>
- [ ] **B231** Human-in-the-loop principle <sub>b.txt:932</sub>
- [ ] **B232** Persistent chat history with timestamps <sub>master.txt:74</sub>
- [ ] **B233** Message retry, streaming and typing state <sub>master.txt:74</sub>
- [ ] **B234** Chat search <sub>master.txt:74</sub>
- [ ] **B235** Chat attachments (PDF/image) <sub>master.txt:74</sub>
- [ ] **B236** Optional consented voice input <sub>master.txt:74</sub>
- [ ] **B237** Accessible read-aloud <sub>master.txt:74</sub>
- [ ] **B238** Do not send sensitive data to unapproved AI providers <sub>master.txt:106</sub>
- [ ] **B239** Prompt-injection and AI-extraction tests <sub>master.txt:184</sub>
- [ ] **B240** CSRF/XSS/SQLi protections <sub>master.txt:106</sub>
- [ ] **B241** Upload validation and malware scanning <sub>master.txt:106</sub>
- [x] **B242** Secrets and dependency scanning (#50: gitleaks + npm audit in CI, Dependabot) <sub>master.txt:106</sub>
- [ ] **B243** Accessibility (keyboard, focus, contrast, mobile) <sub>master.txt:173, 184, 200</sub>
- [ ] **B244** Playwright E2E incl. critical scenario (register → consent → chat dialysis → confirm → alert → family/doctor see → ack → revoke → denied; no log leakage) <sub>master.txt:102, 173, 186</sub>
- [ ] **P010** AI advisor (Gemini) with verified knowledge base, 103 on emergency, fallback model <sub>PLAN.md 1b</sub>
- [ ] **P011** Evidence analysis: clarifying questions → 30–40 Europe PMC articles → verbatim quotes verified against abstract → no uncited claims; highlight, PubMed/DOI links, evidence levels, cause groups, age filters <sub>PLAN.md 1c</sub>
- [ ] **P030** Name the assistant; name used in session <sub>PLAN.md 1c</sub>
- [ ] **P034** Voice message → automatic voice reply <sub>PLAN.md 1c</sub>

### #15 — Buraxılış, monitorinq, pilot hazırlığı (14)

- [ ] **A228** Centralized logging and monitoring (OpenTelemetry + Prometheus/Grafana) <sub>1082, 2248</sub>
- [ ] **A229** Docker + CI/CD reproducible deployment <sub>226, 2247</sub>
- [ ] **A230** Encrypted backups and restore tests <sub>1183, 2393</sub>
- [ ] **A231** Integration and load tests before pilot <sub>2459</sub>
- [ ] **A232** Clinical pilot with consented and anonymized data <sub>103, 344, 2457</sub>
- [ ] **A233** Clinician feedback collection during pilot <sub>345</sub>
- [ ] **A234** Doctor usage and usefulness metrics, and impact on clinical decisions <sub>378, 507</sub>
- [ ] **B245** Definition of done: backend-connected, states, unit/integration/DB/auth/consent tests, build/lint pass <sub>master.txt:184</sub>
- [ ] **B246** Independent review, regression, release notes, readiness gates <sub>master.txt:177</sub>
- [ ] **B247** Demo deployment with synthetic demo accounts <sub>master.txt:177, 188</sub>
- [ ] **B248** Health checks <sub>master.txt:102</sub>
- [ ] **B249** Release demo covering all modules; explicitly list incomplete features and external dependencies <sub>master.txt:188</sub>
- [ ] **B250** Clinical deployment only after clinical validation, legal/security approval and authorized integrations <sub>master.txt:10, 188; b.txt:956</sub>
- [ ] **B251** Pilot with ethics/legal approval, performance and fairness checks <sub>b.txt:634-635</sub>

### #19 — Risk mühərriki, model və sübut reyestri, triaj (51)

- [ ] **A275** CPIP cancer risk engine as a separate AI engine <sub>4, 54, 2466</sub>
- [ ] **A276** Risk models: breast, colorectal, prostate, ovarian modules; only one enabled at MVP <sub>606-618, 887</sub>
- [ ] **A277** Model selection per cancer type <sub>1124</sub>
- [ ] **A278** Personal risk profile per patient <sub>466</sub>
- [ ] **A279** Dynamic risk recalculation whenever new data arrives <sub>485, 590</sub>
- [ ] **A280** Risk shown as statistical probability over a time period, with uncertainty; no definitive outcome prediction <sub>920, 1954</sub>
- [ ] **A281** Explainability service showing contributing factors and model limitations <sub>236, 467, 591, 716-717, 1114</sub>
- [ ] **A282** Show data gaps, missing inputs and result reliability <sub>873, 883, 1126</sub>
- [ ] **A283** Risk results reviewed by doctor, who decides independently <sub>56, 1127-1128</sub>
- [ ] **A284** Suggest screening or genetic counseling to the doctor <sub>192, 794</sub>
- [ ] **A285** Model registry: versioning and monitoring <sub>714-715, 2273</sub>
- [ ] **A286** Registry of external models (BOADICEA/CanRisk, Gail, IBIS/Tyrer-Cuzick, BCSC, BRCAPRO) with data requirements, license and limitations <sub>853, 1014-1019</sub>
- [ ] **A287** Continuous monitoring of model performance and errors <sub>237</sub>
- [ ] **A288** Planned model change control (PCCP) <sub>697</sub>
- [ ] **A289** ai_assessments record stores result, model version, source and doctor review <sub>2301</sub>
- [ ] **A290** Validation engine: Model A vs B vs C on the same cohort <sub>652-657, 718, 1036-1040</sub>
- [ ] **A291** Validation metrics: AUROC, AUPRC, sensitivity, specificity, PPV, NPV, calibration intercept/slope, Brier, decision curve analysis <sub>379, 660-667, 1041-1052</sub>
- [ ] **A292** Per-disease and per-use-case performance targets, not a single AUC target <sub>669, 1053</sub>
- [ ] **A293** Subgroup validation by age, sex, family history, genetic status, ethnicity/geography <sub>506, 666, 1056-1061</sub>
- [ ] **A294** Bias and performance analysis <sub>339</sub>
- [ ] **A295** Population-aware calibration and adaptation to the Azerbaijan population, plus per-country validation <sub>470, 592-602, 690, 1062-1063</sub>
- [ ] **A296** Evidence registry: source, publication date, study type, evidence level, disease, last-updated date <sub>1103-1111, 2028, 2156</sub>
- [ ] **A297** Every data element or risk factor justified by evidence before use in a model <sub>782, 935-943</sub>
- [ ] **A298** Clinical decision support with evidence-based risk results and next-step guidance <sub>1116, 1535</sub>
- [ ] **B258** Validated, disease-specific risk models only, after clinical approval <sub>b.txt:62, 485; master.txt:99</sub>
- [ ] **B259** Risk engine: first clinical module integration (P0) <sub>b.txt:772-773</sub>
- [ ] **B260** Oncology models (CanRisk/BOADICEA, Tyrer-Cuzick, NCI/NCCN) <sub>b.txt:381-384</sub>
- [ ] **B261** Cardiovascular model (SCORE2, region-calibrated) <sub>b.txt:385-388</sub>
- [ ] **B262** Diabetes/metabolic model (FINDRISC) <sub>b.txt:389-392</sub>
- [ ] **B263** Kidney model (KDIGO, eGFR + albuminuria) <sub>b.txt:393-396</sub>
- [ ] **B264** Liver and respiratory (GOLD/GINA, spirometry) models <sub>b.txt:397-404</sub>
- [ ] **B265** Per-module governance: clinical lead, methodology, version registry, input data dictionary, validation protocol, fitness criteria <sub>b.txt:420</sub>
- [ ] **B266** Never transfer a model across diseases or use one model/percentage for all <sub>b.txt:420, 462</sub>
- [ ] **B267** No risk percentage when model scope or population doesn't fit <sub>b.txt:418</sub>
- [ ] **B268** Distinguish carrier probability vs future risk vs current disease probability <sub>b.txt:93-105</sub>
- [ ] **B269** Cross-model conflict detection <sub>b.txt:304, 341</sub>
- [ ] **B270** Local population calibration and fairness checks <sub>b.txt:92, 344, 646-648</sub>
- [ ] **B271** Model registry stores validation metrics (AUC, calibration, sens/spec, subgroup, missingness, utility, psychometric) <sub>b.txt:507-513</sub>
- [ ] **B272** Model version, performance, bias and drift monitoring <sub>b.txt:471</sub>
- [ ] **B273** Risk report shows model name, version, data date, risk interval, limitations, sources, missing data, next step <sub>b.txt:129-132, 488</sub>
- [ ] **B274** Evidence registry: source, guideline, version, date, population, license, model provenance (P0) <sub>b.txt:332, 350, 775-776</sub>
- [ ] **B275** Evidence card per recommendation: reason, basis, source date, applicability, limitation, doctor review <sub>b.txt:833-841</sub>
- [ ] **B276** Citation detail: source name/date, page/section, cited part, original language, AZ translation; doctor can open original <sub>b.txt:852-859</sub>
- [ ] **B277** Trusted source catalogue: WHO, NICE, PubMed, Cochrane, NCI, ClinVar, NHS, NCCN, PGS Catalog <sub>b.txt:321-331, 862-870</sub>
- [ ] **B278** Evidence levels (systematic review, guideline, primary study, expert opinion) <sub>b.txt:871</sub>
- [ ] **B279** Evidence pipeline: search, source verification, date, evidence level, indexing <sub>b.txt:875-876</sub>
- [ ] **B280** RAG + clinical knowledge base + pgvector semantic search over evidence <sub>b.txt:439-440, 872-878, 952-953</sub>
- [ ] **B281** Symptom triage: urgent vs planned evaluation <sub>b.txt:81, 828</sub>
- [ ] **B282** Symptom analysis: duration, relations, risk factors, red flags <sub>b.txt:817-818</sub>
- [ ] **B283** Personalized test suggestions by age, sex, symptoms, history and country guidelines <sub>b.txt:821-822, 827-828</sub>
- [ ] **B284** Translated evidence not auto-applied locally; consider local protocols and drug availability <sub>b.txt:910-911</sub>

### #23 — Çoxdilli tibbi tərcümə (3)

- [ ] **B288** Medical translation pipeline: terminology extraction, translation, expert validation <sub>b.txt:897-907</sub>
- [ ] **B289** Bilingual report: original + validated translation + source <sub>b.txt:908-910, 931, 940</sub>
- [ ] **B290** Country-specific language and clinical rules (e.g. Germany) <sub>b.txt:905, 910</sub>

## Sprintdən sonra / Post-sprint

### #46 — Körpə ağlaması köməkçisi / Newborn cry helper

- [x] **N001** Ağlamanı yazmaq (10 san), səs cihazda təhlil olunur, serverə getmir, saxlanmır <sub>#46</sub>
- [x] **N002** Təcili əlamətlər əvvəl (NHS) → 103; bu halda səbəb/tövsiyə yoxdur <sub>#46</sub>
- [x] **N003** Kontekst sualları + zəif səs ipucu → ehtimal olunan səbəblər, "niyə" izahı ilə; rəqəm/skor yoxdur <sub>#46</sub>
- [x] **N004** Hər səbəbə tövsiyə (gəyirtmə, velosiped hərəkəti, qarın masajı, yuxu, bez, yaxınlıq) + rəsmi video <sub>#46</sub>
- [x] **N005** "Heç vaxt silkələməyin" və valideyn yorğunluğu xəbərdarlığı; kolik izahı <sub>#46</sub>
- [ ] **N006** Pediatr təsdiqi (qaydalar və mətnlər) — klinik təsdiq lazımdır <sub>#46</sub>

