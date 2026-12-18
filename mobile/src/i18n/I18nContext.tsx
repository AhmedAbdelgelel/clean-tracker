import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { getLocales } from 'expo-localization';
import { configureLocale } from '../api/client';
import { setArabicFont } from '../theme/tokens';
import { ar } from './ar';
import { en, type Dict } from './en';

export type Lang = 'en' | 'ar';
const KEY = 'cleantrack.lang.v1';

type ChevronName = 'chevron-left' | 'chevron-right';

export interface I18n {
  lang: Lang;
  isRTL: boolean;
  t: Dict;
  setLang: (l: Lang) => void;
  /** direction-aware primitives */
  row: 'row' | 'row-reverse';
  start: 'left' | 'right';
  /** icon pointing "forward" / "back" in the current reading direction */
  forward: ChevronName;
  backward: ChevronName;
  /** Intl locale (Latin digits for Arabic so times and codes stay readable) */
  locale: string;
}

const I18nContext = createContext<I18n | null>(null);

function deviceLang(): Lang {
  try {
    return getLocales()[0]?.languageCode === 'ar' ? 'ar' : 'en';
  } catch {
    return 'en';
  }
}

export function I18nProvider({ children }: { children: React.ReactNode }): React.JSX.Element {
  const [lang, setLangState] = useState<Lang>(deviceLang);

  useEffect(() => {
    AsyncStorage.getItem(KEY)
      .then((v) => {
        if (v === 'en' || v === 'ar') setLangState(v);
      })
      .catch(() => undefined);
  }, []);

  // keep fonts + API client in step with the language *before* children render
  setArabicFont(lang === 'ar');
  configureLocale(lang, (lang === 'ar' ? ar : en).common.network);

  const setLang = useCallback((l: Lang) => {
    setLangState(l);
    AsyncStorage.setItem(KEY, l).catch(() => undefined);
  }, []);

  const value = useMemo<I18n>(() => {
    const rtl = lang === 'ar';
    return {
      lang,
      isRTL: rtl,
      t: rtl ? ar : en,
      setLang,
      row: rtl ? 'row-reverse' : 'row',
      start: rtl ? 'right' : 'left',
      forward: rtl ? 'chevron-left' : 'chevron-right',
      backward: rtl ? 'chevron-right' : 'chevron-left',
      locale: rtl ? 'ar-EG-u-nu-latn' : 'en-US',
    };
  }, [lang, setLang]);

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18n {
  const v = useContext(I18nContext);
  if (!v) throw new Error('useI18n outside I18nProvider');
  return v;
}
