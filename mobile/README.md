# Medical Assistant — pasiyent mobil tətbiqi (Expo, #24)

Qabıq (shell): giriş, alt naviqasiya **Sağlamlıq · Mesajlar · Ailəm · Profil**, veb ilə eyni `/api/v1` API.

- **Təhlükəsizlik:** sessiya (token + gizlədilmiş FİN) yalnız OS keystore-da (`expo-secure-store`, `WHEN_UNLOCKED_THIS_DEVICE_ONLY`). Açıq FİN, PIN və sağlamlıq məlumatı cihazda saxlanılmır. API yalnız https (lokal emulyator üçün `http://10.0.2.2`).
- **Giriş:** FİN + OTP (#2) hələ qoşulmayıb, ona görə yalnız sintetik demo hesab var.
- **Mesajlar:** yalnız lokal demo; real mesajlaşma #10-da gələcək.

```bash
cd mobile
npm ci
EXPO_PUBLIC_API_URL=http://10.0.2.2:8080 npx expo start --android   # Android emulyator + lokal backend
npx tsc --noEmit && npx expo-doctor                                 # CI-da da işləyir
```

Core məntiq testləri (`src/core/*.test.ts`) kök `npm test` (vitest) ilə işləyir.

Mağazaya buraxılış bu həftənin işi deyil.
