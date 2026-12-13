# Klinik qaydalar — təsdiq statusu / Clinical rules — approval status

Bu sənəd sistemdə olan hər klinik məntiqi və onun həkim təsdiqi statusunu göstərir. Heç biri klinik cəhətdən təsdiqlənməyib (synthetic-data MVP).

| Qayda | Harada | Status |
|---|---|---|
| Pasiyentə xas hədlər (alert_rule) | backend `AlertEngine`, prototip `src/alerts/limits.ts` | Hədləri müalicə edən həkim yazır, başqa həkim təsdiqləyir. Sistem hədd təklif etmir. |
| Təcili simptom siyahısı: chest-pain, breathlessness, fainting, confusion, seizure, severe-bleeding → kritik, 103 | `AlertEngine.EMERGENCY_SYMPTOMS` | **Klinik təsdiq gözləyir** |
| Prototip DEMO hədləri (`DEMO_LIMITS`) | `src/rules.ts` | Yalnız demo; ekranda "DEMO hədd" kimi göstərilir; backend-də yoxdur |
| Dərman yoxlaması: allergiya / əks-reaksiya / aktiv dərman təkrarı (ad uyğunluğu) | `MedicationSafetyService` | Deterministik; qarşılıqlı təsir, doza, böyrək/qaraciyər, hamiləlik yoxlanmır (`notChecked`) |
| Körpə ağlaması köməkçisi (#46): 16 təcili əlamət (NHS: hərarət/soyuqluq, zəif-incə ağlama, nəfəs, halsızlıq, qıcolma, göyərmə/mərmər dəri, əmgək, sərt boyun, səpgi, yaşıl qusma, nəcisdə qan, 12 saat yaş bez yox, 1 yaşdan kiçikdə baş zədəsi) → seçilən kimi 103; bu gün həkim: uzun ağlama, 6 aydan böyükdə ≥39°C, az bez, fəvvarə qusma; kontekst sualları (çəki 2–3) + cihazda səs ipucu (çəki 1; valideyn cavablarının öz çəkisi ≥2 olmasa səbəb siyahıya düşmür) → ehtimal olunan səbəb sıralaması (rəqəm/faiz yoxdur); tövsiyələr NHS/UNICEF/Lullaby Trust | `src/baby/cry.ts`, `src/baby/cryContent.ts` | **Klinik təsdiq gözləyir** (pediatr). Səsdən ağlama tipinin tanınması elmi cəhətdən təsdiqlənməyib — ekranda yazılır. Səs serverə getmir, saxlanmır. |

Real istifadədən əvvəl: klinik, hüquqi və təhlükəsizlik baxışı (AGENTS.md "Safety").
