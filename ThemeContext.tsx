import React, { createContext, useContext, useState, useEffect } from 'react';

export type ThemeName = 'dark' | 'light';

const normalizeTheme = (saved: string | null): ThemeName => {
  if (saved === 'dark' || saved === 'hermes-dark') return 'dark';
  return 'light';
};

interface ThemeContextType {
  theme: ThemeName;
  setTheme: (t: ThemeName) => void;
}

const THEME_STORAGE_KEY = 'config-vault-theme';

const ThemeContext = createContext<ThemeContextType>({
  theme: 'light',
  setTheme: () => {},
});

export const useTheme = () => useContext(ThemeContext);

export const ThemeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [theme, setThemeState] = useState<ThemeName>(() => {
    try {
      return normalizeTheme(localStorage.getItem(THEME_STORAGE_KEY));
    } catch {
      return 'light';
    }
  });

  useEffect(() => {
    const api = (window as any).electronAPI;
    if (!api?.isElectron || !api?.loadSettings) return;
    api.loadSettings().then((settings: any) => {
      if (settings?.theme) {
        const next = normalizeTheme(settings.theme);
        setThemeState(next);
      }
    }).catch(() => {});
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    // 整个界面同一帧换色，不让几百个元素各自渐变
    root.setAttribute('data-theme-switching', '');
    root.setAttribute('data-theme', theme);
    root.classList.toggle('dark', theme === 'dark');
    requestAnimationFrame(() => requestAnimationFrame(() => root.removeAttribute('data-theme-switching')));
    try {
      localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch (err) {
      console.warn('[Theme] localStorage 写入失败:', err);
    }
    const api = (window as any).electronAPI;
    if (api?.isElectron && api?.loadSettings && api?.saveSettings) {
      api.loadSettings().then((existing: any) => {
        const base = existing && typeof existing === 'object' ? existing : {};
        if (base.theme !== theme) {
          api.saveSettings({ ...base, theme }).catch(() => {});
        }
      }).catch(() => {});
    }
  }, [theme]);

  const setTheme = (t: ThemeName) => setThemeState(t);

  return (
    <ThemeContext.Provider value={{ theme, setTheme }}>
      {children}
    </ThemeContext.Provider>
  );
};
