import { describe, expect, it } from 'vitest'
import { isUrgent } from './urgent'

describe('103 banner, shown before any AI answer', () => {
  it.each(['Qanaxma var', 'Huşunu itirdi', 'Nəfəs darlığı başladı', 'QICOLMA keçirir', 'Sinə ağrısı var', 'Yaşamaq istəmirəm',
    'Qarnımda şiddətli ağrı var', 'Ağrı dözülməzdir', 'ŞİDDƏTLİ BAŞ AĞRISI', 'Körpənin hərarəti 39-dur', 'Körpəm əmmir', 'Yenidoğulmuş əmə bilmir'])('urgent: %s', (t) => expect(isUrgent(t)).toBe(true))
  it.each(['Dializ xəstəsi nə qədər maye içə bilər?', 'Yüngül baş ağrısı var', 'Hamiləlikdə baş ağrısı nə vaxt təhlükəlidir?', 'Körpəyə hansı paltar alım?', 'Salam'])('not urgent: %s', (t) => expect(isUrgent(t)).toBe(false))
})
