import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { readPref, writePref } from '@shared/lib/prefs';

export type Theme = 'dark' | 'light';
const ThemeContext = createContext<{ theme: Theme; toggle: () => void } | null>(null);
/** 저장된 테마가 없을 때의 기본값(사용자 결정: 다크, OS 색 설정은 보지 않는다). */
export const DEFAULT_THEME: Theme = 'dark';

/** 사용자가 직접 고른(저장한) 테마. 없으면 null. */
function storedTheme(): Theme | null {
  const saved = readPref<Theme | 'none'>('theme', ['dark', 'light'], 'none');
  if (saved !== 'none') return saved;
  // 저장소를 읽을 수 없는 환경에서는 theme-init.js 가 정한 값을 쓴다.
  const preset = document.documentElement.dataset.theme;
  return preset === 'light' ? 'light' : null;
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [chosen, setChosen] = useState<Theme | null>(storedTheme);
  const theme = chosen ?? DEFAULT_THEME;

  useEffect(() => {
    // 저장값이 없어도 data-theme 를 둔다(기본 다크). 저장은 사용자가 직접 전환할 때만 한다.
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  useEffect(() => {
    // 첫 렌더 이후에만 배경·글자색 전환 효과를 켠다(base.css 의 html.theme-ready).
    document.documentElement.classList.add('theme-ready');
  }, []);

  const toggle = useCallback(() => {
    // 사용자가 명시적으로 전환할 때만 저장한다(기본값은 저장하지 않는다).
    const next: Theme = theme === 'dark' ? 'light' : 'dark';
    writePref('theme', next);
    setChosen(next);
  }, [theme]);

  const value = useMemo(() => ({ theme, toggle }), [theme, toggle]);
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error('useTheme 은 ThemeProvider 안에서만 사용');
  return ctx;
}
