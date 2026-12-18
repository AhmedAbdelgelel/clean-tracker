import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { fmt, type Fmt } from '@/lib/format'
import { detectLang, localeFor, setStoredLang, translate, type Lang, type Vars } from './core'
import type { Key } from './en'

export type { Key, Lang }

interface I18n {
  lang: Lang
  dir: 'ltr' | 'rtl'
  locale: string
  t: (key: Key, vars?: Vars) => string
  setLang: (l: Lang) => void
  toggleLang: () => void
  fmt: Fmt
}
const Ctx = createContext<I18n | null>(null)

export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(detectLang)
  const dir = lang === 'ar' ? 'rtl' : 'ltr'

  useEffect(() => {
    document.documentElement.lang = lang
    document.documentElement.dir = dir
  }, [lang, dir])

  const setLang = useCallback((l: Lang) => {
    setStoredLang(l)
    setLangState(l)
  }, [])

  const value = useMemo<I18n>(() => {
    const locale = localeFor(lang)
    return {
      lang,
      dir,
      locale,
      t: (key, vars) => translate(lang, key, vars),
      setLang,
      toggleLang: () => setLang(lang === 'ar' ? 'en' : 'ar'),
      fmt: fmt(locale),
    }
  }, [lang, dir, setLang])

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useI18n(): I18n {
  const v = useContext(Ctx)
  if (!v) throw new Error('useI18n outside I18nProvider')
  return v
}
