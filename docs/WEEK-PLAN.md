# 7 günlük sprint planı / 1-week sprint plan

**4–10 dekabr 2026 · Asia/Baku.** Sahibin qərarı (2026-12-04): 15 günlük plan (#1–#15) 7 günə endirildi; sənədlərdə olub issue-larda olmayan funksiyalar üçün #17–#19 və #21–#24 açıldı. Bütün 631 tələbin issue/gün xəritəsi: **docs/FEATURES.md**; hər günün yoxlama siyahısı: docs/days/dNN.md; hər gün üçün ayrıca qaralama PR.
Mənbələr: Medical_Assistant_Master_Prompt_v4.docx (docs/MASTER-PROMPT.md), Medical assistant.docx, CPIP dossier (2_5215623987215772530.docx), DESIGN.md. Hər issue-nun altında sənədlərdən çıxarılmış funksiya siyahısı şərh kimi var.

| Gün | Tarix | Milestone | Issue-lar | Branch |
|---|---|---|---|---|
| 1 | 4 dek (cümə) | Gün 1 · 04 dek | #1 Arxitektura, CI · #2 FİN, OTP, RBAC, razılıq | sprint/d01-implementation (PR #16) |
| 2 | 5 dek | Gün 2 · 05 dek | #3 Spring Boot + PostgreSQL · #4 Landing, vizual sistem, i18n | sprint/d02-implementation |
| 3 | 6 dek | Gün 3 · 06 dek | #5 Ailə, abunə · #6 Dializ API · #7 Dializ UI, qrafiklər | sprint/d03-implementation |
| 4 | 7 dek | Gün 4 · 07 dek | #8 Klinik xəbərdarlıq mühərriki · #9 Həkim paneli, FİN axtarışı · #24 Mobil tətbiq (React Native) | sprint/d04-implementation |
| 5 | 8 dek | Gün 5 · 08 dek | #10 Bildirişlər · #11 Ailə ağacı, genetika, analizlər · #17 Mütəxəssis kataloqu, yoxlama · #21 Tədqiqat paneli | sprint/d05-implementation |
| 6 | 9 dek | Gün 6 · 09 dek | #12 Psixologiya, xroniki modullar · #13 Görüş, resept, FHIR, sandbox · #18 Aptek, QR · #22 DICOM təməli | sprint/d06-implementation |
| 7 | 10 dek | Gün 7 · 10 dek | #14 AI, təhlükəsizlik, E2E · #15 Buraxılış · #19 Risk mühərriki çərçivəsi, model/sübut reyestri · #23 Tibbi tərcümə | sprint/d07-implementation |

Əlavə: PR #20 (`stage2-support → main`) — mövcud prototip; sprint branch-ları onun üzərində qurulur.

## "davam" protokolu
1. Bakı vaxtı ilə bu günün tarixini müəyyən et; docs/SPRINT-STATE.json, docs/PROGRESS.md, `git status`, açıq issue/PR və CI-ni oxu.
2. **Tarixə görə yox, tamamlanmaya görə** işlə: ən erkən günün bağlanmamış issue-su götürülür. Keçmiş gün bitməyibsə, əvvəl o bitirilir (gecikmə hesabatda göstərilir).
3. Həmin günün branch/PR-ını davam etdir (yoxdursa yarat), kod + test, build/lint/test, commit, push, PR-ı faktiki nəticələrlə yenilə.
4. SPRINT-STATE.json və PROGRESS.md-ni yenilə; gün sonunda docs/reports/YYYY-MM-DD.md (AZ + EN).
5. Merge yalnız sahibin icazəsi ilə; issue yalnız qəbul meyarları tamam olanda bağlanır.

## Reallıq qeydi
Bir gündə 2–3 issue-nu tam "Definition of done" səviyyəsində (müstəqil review, klinik təsdiq) bitirmək mümkün deyil. Hər gün işlək, testli, PR-da olan funksiya çatdırılır; tamamlanmayan hissələr issue-da açıq qalır və hesabatda göstərilir. Bu həftənin nəticəsi sintetik məlumatlı demo MVP-dir, klinik buraxılış deyil.
