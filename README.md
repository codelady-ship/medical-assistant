# Ailə Sağlıq Köməkçisi (medical-assistant)

Ailə üzvlərinin xroniki xəstəliklərini evdən izləmək və həkimlə paylaşmaq üçün sadə köməkçi.
Uzunmüddətli vizyon: **CPIP** (`Downloads/medical asistant.docx`) — bu repo onun ilk, kiçik və işlək hissəsidir.

## Necə işləyir (ilk modul: dializ)

1. Ailə üzvü **FİN kodu** ilə daxil olur.
2. Xəstə ailə üzvünü əlavə edir (adı + FİN kodu), məsələn dializ xəstəsi.
3. Hər dializdən sonra nəticəni yazır: çəki əvvəl/sonra, təzyiq, nəbz, çəkilən maye, özünü necə hiss edir.
4. Problem ehtimalı olanda ailə üzvünün **ekranında böyük xəbərdarlıq** çıxır.
5. Həkim pasiyentin **FİN kodunu** yazanda eyni məlumatı və xəbərdarlıqları görür.

**Yaşlılar üçün:** böyük yazı (3 ölçü), güclü kontrast rejimi, böyük düymələr, sadə dil.

## Vacib

- Proqram **həkimi əvəz etmir, diaqnoz qoymur**. Xəbərdarlıq hədləri hazırda **demo** hədlərdir;
  real istifadədə hər xəstə üçün **həkim** təyin etməlidir.
- Hazırda yalnız **uydurma (sintetik) məlumat**. Real FİN və tibbi məlumat yalnız təhlükəsiz backend,
  razılıq və hüquqi əsas qurulandan sonra.

## İşə salmaq

```bash
npm install
npm run dev
```

Demo: ailə FİN `7XYZ789`, xəstə FİN `5ABC123`.

## Mərhələlər

Bax: [PLAN.md](PLAN.md)
