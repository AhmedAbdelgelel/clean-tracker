import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useColorScheme } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { dark, light, type Palette } from './tokens';

const KEY = 'cleantrack.theme.v1';
export type Mode = 'light' | 'dark';

interface ThemeValue {
  c: Palette;
  mode: Mode;
  isDark: boolean;
  setMode: (m: Mode) => void;
}

const ThemeContext = createContext<ThemeValue | null>(null);

export function ThemeProvider({ children }: { children: React.ReactNode }): React.JSX.Element {
  const system = useColorScheme();
  const [saved, setSaved] = useState<Mode | null>(null);

  useEffect(() => {
    AsyncStorage.getItem(KEY)
      .then((v) => {
        if (v === 'light' || v === 'dark') setSaved(v);
      })
      .catch(() => undefined);
  }, []);

  const mode: Mode = saved ?? (system === 'dark' ? 'dark' : 'light');
  const setMode = useCallback((next: Mode) => {
    setSaved(next);
    AsyncStorage.setItem(KEY, next).catch(() => undefined);
  }, []);

  const value = useMemo<ThemeValue>(
    () => ({ c: mode === 'dark' ? dark : light, mode, isDark: mode === 'dark', setMode }),
    [mode, setMode],
  );
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeValue {
  const v = useContext(ThemeContext);
  if (!v) throw new Error('useTheme outside ThemeProvider');
  return v;
}
