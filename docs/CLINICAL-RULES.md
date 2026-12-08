# Klinik qaydalar — təsdiq statusu / Clinical rules — approval status

Bu sənəd sistemdə olan hər klinik məntiqi və onun həkim təsdiqi statusunu göstərir. Heç biri klinik cəhətdən təsdiqlənməyib (synthetic-data MVP).

| Qayda | Harada | Status |
|---|---|---|
| Pasiyentə xas hədlər (alert_rule) | backend `AlertEngine`, prototip `src/alerts/limits.ts` | Hədləri müalicə edən həkim yazır, başqa həkim təsdiqləyir. Sistem hədd təklif etmir. |
| Təcili simptom siyahısı: chest-pain, breathlessness, fainting, confusion, seizure, severe-bleeding → kritik, 103 | `AlertEngine.EMERGENCY_SYMPTOMS` | **Klinik təsdiq gözləyir** |
| Prototip DEMO hədləri (`DEMO_LIMITS`) | `src/rules.ts` | Yalnız demo; ekranda "DEMO hədd" kimi göstərilir; backend-də yoxdur |
| Dərman yoxlaması: allergiya / əks-reaksiya / aktiv dərman təkrarı (ad uyğunluğu) | `MedicationSafetyService` | Deterministik; qarşılıqlı təsir, doza, böyrək/qaraciyər, hamiləlik yoxlanmır (`notChecked`) |

Real istifadədən əvvəl: klinik, hüquqi və təhlükəsizlik baxışı (AGENTS.md "Safety").
