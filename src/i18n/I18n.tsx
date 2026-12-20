import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { initialLang, saveChoice } from './deviceLang'
import { translate, type Key, type Lang } from './strings'

interface Ctx { lang: Lang; setLang: (l: Lang) => void; t: (k: Key, vars?: Record<string, string | number>) => string }
const I18nContext = createContext<Ctx>({ lang: 'az', setLang: () => {}, t: (k, v) => translate('az', k, v) })

export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setLang] = useState<Lang>(() => initialLang())
  useEffect(() => {
    document.documentElement.lang = lang
  }, [lang])
  const value = useMemo<Ctx>(() => ({ lang, setLang: (l) => { saveChoice(l); setLang(l) }, t: (k, v) => translate(lang, k, v) }), [lang])
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>
}

export const useI18n = () => useContext(I18nContext)
