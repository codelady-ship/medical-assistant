# Synthetic fixtures / Sintetik məlumat

Hamısı uydurmadır. Real FİN 7 simvoldur; buradakı identifikatorlar `SYN` + 5 rəqəm (8 simvol) formatındadır,
ona görə real FİN ilə üst-üstə düşə bilməz. `scripts/check-synthetic.mjs` CI-da bunu yoxlayır.

All records are invented. Identifiers use the 8-character `SYN#####` form, which cannot collide with a real
7-character Azerbaijani FIN. CI rejects any fixture that breaks this rule, carries an e-mail outside
`example.org`, or a phone number outside the reserved demo range `+994000000xxx`.
