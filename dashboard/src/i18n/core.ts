import { ar } from './ar'
import { en, type Key } from './en'

export type Lang = 'en' | 'ar'
export type Vars = Record<string, string | number>
const dicts: Record<Lang, Record<Key, string>> = { en, ar }
const STORE = 'ct-lang'

export function detectLang(): Lang {
  try {
    const saved = localStorage.getItem(STORE)
    if (saved === 'ar' || saved === 'en') return saved
  } catch {
    /* ignore */
  }
  return typeof navigator !== 'undefined' && navigator.language.toLowerCase().startsWith('ar') ? 'ar' : 'en'
}

let current: Lang = detectLang()
export const getLang = (): Lang => current
export function setStoredLang(l: Lang): void {
  current = l
  try {
    localStorage.setItem(STORE, l)
  } catch {
    /* ignore */
  }
}

export function translate(lang: Lang, key: Key, vars?: Vars): string {
  const s = dicts[lang][key]
  return vars ? s.replace(/\{(\w+)\}/g, (_m, k: string) => String(vars[k] ?? '')) : s
}
/** Translate with the currently active language (for non-React code such as the API client). */
export const tStatic = (key: Key, vars?: Vars): string => translate(current, key, vars)

export const localeFor = (lang: Lang): string => (lang === 'ar' ? 'ar-EG-u-nu-latn' : 'en-US')
