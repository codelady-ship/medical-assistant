import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { initialLang, saveChoice } from './deviceLang'
import { inner } from './inner'
import { translate, type Key, type Lang } from './strings'

interface Ctx { lang: Lang; setLang: (l: Lang) => void; t: (k: Key, vars?: Record<string, string | number>) => string
  /** Inner screens: pass the Azerbaijani text (./inner.ts). */
  tx: (az: string, vars?: Record<string, string | number>) => string }
const I18nContext = createContext<Ctx>({ lang: 'az', setLang: () => {}, t: (k, v) => translate('az', k, v), tx: (a, v) => inner('az', a, v) })

export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setLang] = useState<Lang>(() => initialLang())
  useEffect(() => {
    document.documentElement.lang = lang
  }, [lang])
  const value = useMemo<Ctx>(() => ({ lang, setLang: (l) => { saveChoice(l); setLang(l) }, t: (k, v) => translate(lang, k, v), tx: (a, v) => inner(lang, a, v) }), [lang])
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>
}

export const useI18n = () => useContext(I18nContext)

/** #40 A part that is still Azerbaijani: in English mode it says so, and carries lang="az" so a screen reader pronounces it correctly. */
export function AzOnly({ children }: { children: ReactNode }) {
  const { lang, tx } = useI18n()
  const en = lang === 'en'
  return <div className="azpart" lang={en ? 'az' : undefined}>{en && <p className="hint azonly" lang="en">{tx('Bu bölmə hələlik yalnız azərbaycancadır.')}</p>}{children}</div>
}
