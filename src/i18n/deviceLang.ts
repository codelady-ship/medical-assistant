import type { Lang } from './strings'

const CHOICE = 'medasist.langChoice'
/** Older versions saved the language on every visit, so a saved "az" there was not a choice; "en" always was. */
const OLD = 'medasist.lang'

/** The first language of the device (in the user's order) that the app has; Azerbaijani when it has none of them. */
export function deviceLang(languages: readonly string[] = typeof navigator === 'undefined' ? [] : navigator.languages ?? [navigator.language]): Lang {
  for (const l of languages) {
    const code = String(l).toLowerCase().split(/[-_]/)[0]
    if (code === 'az' || code === 'en') return code
  }
  return 'az'
}

/** The language picked with the switch wins; otherwise the device language. */
export function initialLang(store: Pick<Storage, 'getItem'> = localStorage, languages?: readonly string[]): Lang {
  const choice = store.getItem(CHOICE)
  if (choice === 'az' || choice === 'en') return choice
  return store.getItem(OLD) === 'en' ? 'en' : deviceLang(languages)
}

export function saveChoice(lang: Lang, store: Pick<Storage, 'setItem'> = localStorage) { store.setItem(CHOICE, lang) }
