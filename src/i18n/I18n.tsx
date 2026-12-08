import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { translate, type Key, type Lang } from './strings'

const STORAGE = 'medasist.lang'
interface Ctx { lang: Lang; setLang: (l: Lang) => void; t: (k: Key, vars?: Record<string, string | number>) => string }
const I18nContext = createContext<Ctx>({ lang: 'az', setLang: () => {}, t: (k, v) => translate('az', k, v) })

export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setLang] = useState<Lang>(() => (localStorage.getItem(STORAGE) === 'en' ? 'en' : 'az'))
  useEffect(() => {
    localStorage.setItem(STORAGE, lang)
    document.documentElement.lang = lang
  }, [lang])
  const value = useMemo<Ctx>(() => ({ lang, setLang, t: (k, v) => translate(lang, k, v) }), [lang])
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>
}

export const useI18n = () => useContext(I18nContext)
