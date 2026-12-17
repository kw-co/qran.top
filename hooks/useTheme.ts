import { useState, useEffect, useCallback } from 'react';
import { safeLocalStorage } from '../utils/storage';
import { runViewTransition } from '../utils/navigation';

export type Theme = 'dark' | 'light' | 'isha' | 'duha';

/**
 * Exact alternating cycle requested:
 * Dark 1 (ليلي ١) -> Light 1 (نهاري ١) -> Dark 2 (ليلي ٢) -> Light 2 (نهاري ٢)
 */
export const THEME_ORDER: Theme[] = ['dark', 'light', 'isha', 'duha'];

export interface ThemeMeta {
  id: Theme;
  name: string;
  shortName: string;
  modeLabel: string;
  desc: string;
  triadLabel: string;
  emoji: string;
  isDark: boolean;
  bgColor: string;
  surfaceColor: string;
  textColor: string;
  primaryColor: string;
  accentColor: string;
  secondaryColor: string;
  patternColor: string;
  themeColorMeta: string;
}

export const THEME_DETAILS: Record<Theme, ThemeMeta> = {
  dark: {
    id: 'dark',
    name: 'غاسق اللازورد (ليلي)',
    shortName: 'غاسق اللازورد',
    modeLabel: 'ليلي ١',
    desc: 'كحلي لازوردي وزمرد وذهب مخطوطات',
    triadLabel: 'ثلاثية اللازورد والزمرد والذهب',
    emoji: '🌙',
    isDark: true,
    bgColor: '#0F1624',
    surfaceColor: '#162032',
    textColor: '#EFECE4',
    primaryColor: '#2B9B82',
    accentColor: '#C99A3B',
    secondaryColor: '#5E9AD0',
    patternColor: '#56C6AC',
    themeColorMeta: '#162032',
  },
  light: {
    id: 'light',
    name: 'ورق المصحف (نهاري)',
    shortName: 'ورق المصحف',
    modeLabel: 'نهاري ١',
    desc: 'ورق شامواه دافئ كالمصحف الطبيعي',
    triadLabel: 'ثلاثية الشامواه وأخضر الروضة والذهب',
    emoji: '☀️',
    isDark: false,
    bgColor: '#F5EFE3',
    surfaceColor: '#FCF9F2',
    textColor: '#231E18',
    primaryColor: '#176342',
    accentColor: '#9E6E16',
    secondaryColor: '#2B666B',
    patternColor: '#176342',
    themeColorMeta: '#F5EFE3',
  },
  isha: {
    id: 'isha',
    name: 'سُكون السِّنديان (ليلي)',
    shortName: 'سُكون السِّنديان',
    modeLabel: 'ليلي ٢',
    desc: 'ليلي دافئ منخفض الضوء الأزرق قبل النوم',
    triadLabel: 'ثلاثية السنديان والكهرمان والمريمية',
    emoji: '🌌',
    isDark: true,
    bgColor: '#151310',
    surfaceColor: '#1E1B16',
    textColor: '#ECE4D6',
    primaryColor: '#B68028',
    accentColor: '#74A66F',
    secondaryColor: '#C87A5C',
    patternColor: '#E2AE55',
    themeColorMeta: '#1E1B16',
  },
  duha: {
    id: 'duha',
    name: 'قرطاس الأندلس (نهاري)',
    shortName: 'قرطاس الأندلس',
    modeLabel: 'نهاري ٢',
    desc: 'نهاري رخامي نقي بفيروزي وقرميدي متزن',
    triadLabel: 'ثلاثية الرخام والفيروز والقرميدي',
    emoji: '🌤️',
    isDark: false,
    bgColor: '#EFF3F2',
    surfaceColor: '#F9FBFA',
    textColor: '#162427',
    primaryColor: '#1D616A',
    accentColor: '#A45328',
    secondaryColor: '#3B6E4C',
    patternColor: '#1D616A',
    themeColorMeta: '#EFF3F2',
  },
};

const syncDocumentTheme = (targetTheme: Theme) => {
  if (typeof document === 'undefined') return;
  const themeClassesToRemove = ['dark', ...THEME_ORDER.map(t => `theme-${t}`)];
  document.documentElement.classList.remove(...themeClassesToRemove);
  document.documentElement.classList.add(`theme-${targetTheme}`);
  if (THEME_DETAILS[targetTheme].isDark) {
    document.documentElement.classList.add('dark');
  }
  const metaThemeColor = document.querySelector('meta[name="theme-color"]');
  if (metaThemeColor) {
    metaThemeColor.setAttribute('content', THEME_DETAILS[targetTheme].themeColorMeta);
  }
};

export const useTheme = () => {
  const [theme, setThemeState] = useState<Theme>(() => {
    try {
      const storedTheme = safeLocalStorage.getItem('theme');
      if (storedTheme && THEME_ORDER.includes(storedTheme as Theme)) {
        return storedTheme as Theme;
      }
    } catch (e) {
      console.error('Could not access localStorage to get theme.', e);
    }

    const prefersDark =
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-color-scheme: dark)').matches;
    return prefersDark ? 'dark' : 'light';
  });

  const applyTheme = useCallback((newTheme: Theme) => {
    safeLocalStorage.setItem('theme', newTheme);
    runViewTransition(() => {
      syncDocumentTheme(newTheme);
      setThemeState(newTheme);
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('app-theme-changed', { detail: newTheme }));
      }
    });
  }, []);

  // Ensure document classes and meta theme-color are synced on mount
  useEffect(() => {
    syncDocumentTheme(theme);
  }, [theme]);

  // Synchronize state across all components using useTheme
  useEffect(() => {
    const handleThemeChange = (e: Event) => {
      const customEvent = e as CustomEvent<Theme>;
      if (customEvent.detail && THEME_ORDER.includes(customEvent.detail)) {
        setThemeState(customEvent.detail);
      }
    };

    const handleStorageChange = (e: StorageEvent) => {
      if (e.key === 'theme' && e.newValue && THEME_ORDER.includes(e.newValue as Theme)) {
        setThemeState(e.newValue as Theme);
        syncDocumentTheme(e.newValue as Theme);
      }
    };

    window.addEventListener('app-theme-changed', handleThemeChange);
    window.addEventListener('storage', handleStorageChange);

    return () => {
      window.removeEventListener('app-theme-changed', handleThemeChange);
      window.removeEventListener('storage', handleStorageChange);
    };
  }, []);

  const cycleTheme = useCallback(() => {
    const currentIndex = THEME_ORDER.indexOf(theme);
    const nextIndex = (currentIndex + 1) % THEME_ORDER.length;
    const newTheme = THEME_ORDER[nextIndex];
    applyTheme(newTheme);
  }, [theme, applyTheme]);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');

    const handleChange = (e: MediaQueryListEvent) => {
      if (!safeLocalStorage.getItem('theme')) {
        const newSystemTheme: Theme = e.matches ? 'dark' : 'light';
        applyTheme(newSystemTheme);
      }
    };

    mediaQuery.addEventListener('change', handleChange);
    return () => mediaQuery.removeEventListener('change', handleChange);
  }, [applyTheme]);

  const currentThemeDetails = THEME_DETAILS[theme];
  const nextThemeDetails = THEME_DETAILS[THEME_ORDER[(THEME_ORDER.indexOf(theme) + 1) % THEME_ORDER.length]];

  return {
    theme,
    setTheme: applyTheme,
    cycleTheme,
    meta: currentThemeDetails,
    name: currentThemeDetails.name,
    shortName: currentThemeDetails.shortName,
    emoji: currentThemeDetails.emoji,
    isDark: currentThemeDetails.isDark,
    nextThemeName: nextThemeDetails.name,
    nextThemePrimaryColor: nextThemeDetails.primaryColor,
  };
};