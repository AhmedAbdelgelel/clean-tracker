import { act, renderHook } from '@testing-library/react'
import type { ReactNode } from 'react'
import { describe, expect, it } from 'vitest'
import { ar } from './ar'
import { en } from './en'
import { localeFor, translate } from './core'
import { I18nProvider, useI18n } from './index'

describe('dictionaries', () => {
  it('en and ar have exactly the same keys', () => {
    expect(Object.keys(ar).sort()).toEqual(Object.keys(en).sort())
  })
  it('no empty strings', () => {
    for (const [k, v] of [...Object.entries(en), ...Object.entries(ar)]) expect(v.trim(), k).not.toBe('')
  })
  it('placeholders match between languages', () => {
    const ph = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort().join(',')
    for (const k of Object.keys(en) as Array<keyof typeof en>) expect(ph(ar[k]), k).toBe(ph(en[k]))
  })
  it('translate interpolates variables', () => {
    expect(translate('en', 'dash.kpi.done', { n: 40 })).toBe('40% done')
    expect(localeFor('ar')).toBe('ar-EG-u-nu-latn')
  })
})

describe('I18nProvider', () => {
  const wrapper = ({ children }: { children: ReactNode }) => <I18nProvider>{children}</I18nProvider>

  it('defaults to English / LTR and flips to Arabic / RTL', () => {
    const { result } = renderHook(() => useI18n(), { wrapper })
    expect(document.documentElement.dir).toBe('ltr')
    expect(document.documentElement.lang).toBe('en')
    act(() => result.current.toggleLang())
    expect(document.documentElement.dir).toBe('rtl')
    expect(document.documentElement.lang).toBe('ar')
    expect(result.current.t('nav.dashboard')).toBe(ar['nav.dashboard'])
    expect(localStorage.getItem('ct-lang')).toBe('ar')
  })
  it('restores the persisted language', () => {
    localStorage.setItem('ct-lang', 'ar')
    renderHook(() => useI18n(), { wrapper })
    expect(document.documentElement.dir).toBe('rtl')
  })
})
