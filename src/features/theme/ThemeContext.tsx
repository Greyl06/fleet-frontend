import React, { createContext, useContext, useEffect, useMemo, useState, useCallback } from 'react';
import { safeStorage } from '@/lib/storage';
import { applyThemeFont } from '@/lib/fonts';
import { apiFetch } from '@/lib/api';

export type Theme = 'light' | 'dark';

export interface HSLColor {
  h: number;
  s: number;
  l: number;
}

export interface ThemeVars {
  background: HSLColor;
  foreground: HSLColor;
  card: HSLColor;
  cardForeground: HSLColor;
  primary: HSLColor;
  primaryForeground: HSLColor;
  secondary: HSLColor;
  muted: HSLColor;
  mutedForeground: HSLColor;
  border: HSLColor;
  accent: HSLColor;
  radius: number;
  fontSans: string;
}

export interface AppThemeState {
  dark: ThemeVars;
  light: ThemeVars;
}

export interface SystemThemeData {
  id: string;
  presetName?: string | null;
  dark: ThemeVars;
  light: ThemeVars;
  updatedBy?: string | null;
  updatedAt?: string | null;
}

export const DEFAULT_DARK_VARS: ThemeVars = {
  background: { h: 222, s: 28, l: 8 },
  foreground: { h: 210, s: 40, l: 96 },
  card: { h: 222, s: 24, l: 11 },
  cardForeground: { h: 210, s: 40, l: 96 },
  primary: { h: 217, s: 91, l: 60 },
  primaryForeground: { h: 222, s: 47, l: 11 },
  secondary: { h: 217, s: 33, l: 17 },
  muted: { h: 217, s: 28, l: 16 },
  mutedForeground: { h: 215, s: 20, l: 62 },
  border: { h: 217, s: 24, l: 20 },
  accent: { h: 217, s: 28, l: 16 },
  radius: 8,
  fontSans: 'Inter',
};

export const DEFAULT_LIGHT_VARS: ThemeVars = {
  background: { h: 220, s: 20, l: 97 },
  foreground: { h: 222, s: 47, l: 11 },
  card: { h: 0, s: 0, l: 100 },
  cardForeground: { h: 222, s: 47, l: 11 },
  primary: { h: 221, s: 83, l: 53 },
  primaryForeground: { h: 210, s: 40, l: 98 },
  secondary: { h: 215, s: 28, l: 93 },
  muted: { h: 215, s: 25, l: 93 },
  mutedForeground: { h: 215, s: 19, l: 40 },
  border: { h: 216, s: 20, l: 88 },
  accent: { h: 215, s: 25, l: 93 },
  radius: 8,
  fontSans: 'Inter',
};

/**
 * Form-control boundary derived from the divider colour: dividers stay quiet, while inputs
 * need 3:1 against the surface (WCAG 1.4.11). Defaults give 216 20% 88% -> 58% (light)
 * and 217 24% 20% -> 45% (dark).
 */
function inputBoundary(border: HSLColor, isDark: boolean): HSLColor {
  const l = isDark ? Math.min(Math.max(border.l + 25, 42), 60) : Math.max(Math.min(border.l - 30, 60), 35);
  return { h: border.h, s: Math.min(border.s, 16), l };
}

const THEME_STORAGE_KEY = 'fleet_theme';

function systemPrefersLight(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-color-scheme: light)').matches
  );
}

/**
 * Switch theme classes without ~350 colour transitions cross-fading while everything else
 * snaps: transitions are off for exactly one frame.
 */
function applyThemeClass(theme: Theme) {
  const root = document.documentElement;
  root.classList.add('theme-switching');
  root.classList.toggle('dark', theme === 'dark');
  root.classList.toggle('light', theme === 'light');
  root.style.colorScheme = theme;
  // Force the new styles to apply before transitions come back.
  void root.offsetWidth;
  requestAnimationFrame(() => root.classList.remove('theme-switching'));
}

export function applyThemeVariables(vars: Partial<ThemeVars>, mode: 'dark' | 'light') {
  if (typeof document === 'undefined') return;
  const hsl = (c: HSLColor) => `${c.h} ${c.s}% ${c.l}%`;
  const isDark = mode === 'dark';
  const styleId = `fleet-theme-${mode}`;
  let style = document.getElementById(styleId) as HTMLStyleElement | null;
  if (!style) {
    style = document.createElement('style');
    style.id = styleId;
    document.head.appendChild(style);
  }
  style.textContent = `
    ${isDark ? '.dark' : '.light'} {
      ${vars.background ? `--background: ${hsl(vars.background)};` : ''}
      ${vars.foreground ? `--foreground: ${hsl(vars.foreground)};` : ''}
      ${vars.card ? `--card: ${hsl(vars.card)};` : ''}
      ${vars.cardForeground ? `--card-foreground: ${hsl(vars.cardForeground)};` : ''}
      ${vars.primary ? `--primary: ${hsl(vars.primary)};` : ''}
      ${vars.primaryForeground ? `--primary-foreground: ${hsl(vars.primaryForeground)};` : ''}
      ${vars.secondary ? `--secondary: ${hsl(vars.secondary)};` : ''}
      ${vars.muted ? `--muted: ${hsl(vars.muted)};` : ''}
      ${vars.mutedForeground ? `--muted-foreground: ${hsl(vars.mutedForeground)};` : ''}
      ${vars.border ? `--border: ${hsl(vars.border)}; --input: ${hsl(inputBoundary(vars.border, isDark))};` : ''}
      ${vars.accent ? `--accent: ${hsl(vars.accent)}; --accent-foreground: ${hsl(vars.foreground || { h: 0, s: 0, l: 100 })};` : ''}
      ${vars.radius !== undefined ? `--radius: ${vars.radius / 16}rem;` : ''}
    }
  `;
  if (vars.fontSans) {
    applyThemeFont(vars.fontSans);
  }
}

export function applySavedThemeVariables() {
  try {
    const savedDark = safeStorage.getItem('fleet_theme_vars_dark');
    if (savedDark) {
      applyThemeVariables(JSON.parse(savedDark), 'dark');
    } else {
      applyThemeVariables(DEFAULT_DARK_VARS, 'dark');
    }

    const savedLight = safeStorage.getItem('fleet_theme_vars_light');
    if (savedLight) {
      applyThemeVariables(JSON.parse(savedLight), 'light');
    } else {
      applyThemeVariables(DEFAULT_LIGHT_VARS, 'light');
    }
  } catch {
    // Fallback silently if storage read or parse fails
  }
}

interface ThemeContextValue {
  theme: Theme;
  toggleTheme: () => void;
  setTheme: (t: Theme) => void;
  systemTheme: SystemThemeData | null;
  isLoadingTheme: boolean;
  refreshTheme: () => Promise<void>;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  // Individual user preference for Dark vs Light mode (stored locally, not forced by admin).
  // Until the user picks one, follow the operating system's setting.
  const [hasExplicitChoice, setHasExplicitChoice] = useState<boolean>(() => {
    try {
      const saved = safeStorage.getItem(THEME_STORAGE_KEY);
      return saved === 'light' || saved === 'dark';
    } catch {
      return false;
    }
  });
  const [theme, setThemeState] = useState<Theme>(() => {
    try {
      const saved = safeStorage.getItem(THEME_STORAGE_KEY) as Theme | null;
      if (saved === 'light' || saved === 'dark') return saved;
    } catch {
      // Fall through to the system preference
    }
    return systemPrefersLight() ? 'light' : 'dark';
  });

  const [systemTheme, setSystemTheme] = useState<SystemThemeData | null>(null);
  const [isLoadingTheme, setIsLoadingTheme] = useState(false);

  // Fetch the authoritative organization theme from the database
  const refreshTheme = useCallback(async () => {
    setIsLoadingTheme(true);
    try {
      const res = await apiFetch('/api/theme');
      if (res.ok) {
        const data = (await res.json()) as SystemThemeData;
        if (data && data.dark && data.light) {
          setSystemTheme(data);
          safeStorage.setItem('fleet_theme_vars_dark', JSON.stringify(data.dark));
          safeStorage.setItem('fleet_theme_vars_light', JSON.stringify(data.light));
          applyThemeVariables(data.dark, 'dark');
          applyThemeVariables(data.light, 'light');
        }
      }
    } catch {
      // Fallback gracefully to locally cached or default variables
      applySavedThemeVariables();
    } finally {
      setIsLoadingTheme(false);
    }
  }, []);

  // 1. Immediately apply cached theme on mount to prevent any visual flicker
  useEffect(() => {
    applySavedThemeVariables();
    void refreshTheme();
  }, [refreshTheme]);

  // 2. React to user changing light vs dark mode
  useEffect(() => {
    applyThemeClass(theme);
  }, [theme]);

  // 3. Persist only an explicit choice; otherwise keep following the OS setting live.
  useEffect(() => {
    if (hasExplicitChoice) {
      safeStorage.setItem(THEME_STORAGE_KEY, theme);
      return;
    }
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const query = window.matchMedia('(prefers-color-scheme: light)');
    const onChange = () => setThemeState(query.matches ? 'light' : 'dark');
    query.addEventListener?.('change', onChange);
    return () => query.removeEventListener?.('change', onChange);
  }, [hasExplicitChoice, theme]);

  const setTheme = useCallback((t: Theme) => {
    setHasExplicitChoice(true);
    setThemeState(t);
  }, []);
  const toggleTheme = useCallback(() => {
    setHasExplicitChoice(true);
    setThemeState((prev) => (prev === 'dark' ? 'light' : 'dark'));
  }, []);
  const value = useMemo(
    () => ({ theme, toggleTheme, setTheme, systemTheme, isLoadingTheme, refreshTheme }),
    [theme, toggleTheme, setTheme, systemTheme, isLoadingTheme, refreshTheme],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error('useTheme must be used inside ThemeProvider');
  return ctx;
}
