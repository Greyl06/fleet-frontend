import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useTheme } from './ThemeContext';
import { useAuth } from '@/features/auth/AuthContext';
import { apiFetch } from '@/lib/api';
import { safeStorage } from '@/lib/storage';
import { cn } from '@/lib/utils';
import { applyThemeFont, loadThemeFont, THEME_FONTS, themeFontStack } from '@/lib/fonts';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { PageHeader } from '@/components/ui/page-header';
import { SegmentedControl, TabList, tabPanelProps, type TabItem } from '@/components/ui/tabs';
import {
  AA_TEXT_CONTRAST,
  MIN_PUBLISH_CONTRAST,
  findContrastIssues,
  formatRatio,
  isBlockingIssue,
} from './contrast';
import { useToast } from '@/components/ui/toast';
import {
  RotateCcw,
  Undo2,
  Sun,
  Moon,
  Download,
  Upload,
  Check,
  Palette,
  Type,
  Layers,
  Sliders,
  Globe,
  Database,
  Info,
  AlertTriangle,
} from 'lucide-react';

// ─── Types ─────────────────────────────────────────────────────────────────────

interface HSLColor {
  h: number;
  s: number;
  l: number;
}

interface ThemeVars {
  // Core
  background: HSLColor;
  foreground: HSLColor;
  // Card
  card: HSLColor;
  cardForeground: HSLColor;
  // Primary
  primary: HSLColor;
  primaryForeground: HSLColor;
  // Secondary / Muted
  secondary: HSLColor;
  muted: HSLColor;
  mutedForeground: HSLColor;
  // Border / Input
  border: HSLColor;
  // Accent
  accent: HSLColor;
  // Radius
  radius: number;
  // Font
  fontSans: string;
}

interface AppThemeState {
  dark: ThemeVars;
  light: ThemeVars;
}

// ─── Defaults ──────────────────────────────────────────────────────────────────

const DEFAULT_DARK: ThemeVars = {
  background: { h: 222, s: 28, l: 8 },
  foreground: { h: 210, s: 40, l: 96 },
  card: { h: 222, s: 24, l: 11 },
  cardForeground: { h: 210, s: 40, l: 96 },
  primary: { h: 217, s: 91, l: 60 },
  primaryForeground: { h: 222, s: 47, l: 11 },
  secondary: { h: 217, s: 33, l: 17 },
  muted: { h: 217, s: 28, l: 16 },
  mutedForeground: { h: 215, s: 20, l: 58 },
  border: { h: 217, s: 24, l: 20 },
  accent: { h: 217, s: 28, l: 16 },
  radius: 8,
  fontSans: 'Inter',
};

const DEFAULT_LIGHT: ThemeVars = {
  background: { h: 220, s: 20, l: 97 },
  foreground: { h: 222, s: 47, l: 11 },
  card: { h: 0, s: 0, l: 100 },
  cardForeground: { h: 222, s: 47, l: 11 },
  primary: { h: 221, s: 83, l: 53 },
  primaryForeground: { h: 210, s: 40, l: 98 },
  secondary: { h: 215, s: 28, l: 93 },
  muted: { h: 215, s: 25, l: 93 },
  mutedForeground: { h: 215, s: 20, l: 43 },
  border: { h: 216, s: 20, l: 88 },
  accent: { h: 215, s: 25, l: 93 },
  radius: 8,
  fontSans: 'Inter',
};

// ─── Theme Presets ─────────────────────────────────────────────────────────────

interface Preset {
  name: string;
  emoji: string;
  dark: Partial<ThemeVars>;
  light: Partial<ThemeVars>;
}

// Button label colours for presets. Every preset names its own so switching presets never keeps
// a label colour that was chosen for a different accent (e.g. white text left on a gold button).
const LABEL_DARK: HSLColor = { h: 222, s: 47, l: 11 };
const LABEL_LIGHT: HSLColor = { h: 210, s: 40, l: 98 };

const PRESETS: Preset[] = [
  {
    name: 'Ocean Blue (Default)',
    emoji: '🌊',
    dark: {
      primary: { h: 217, s: 91, l: 60 },
      primaryForeground: LABEL_DARK,
      background: { h: 222, s: 28, l: 8 },
    },
    light: {
      primary: { h: 221, s: 83, l: 53 },
      primaryForeground: LABEL_LIGHT,
      background: { h: 220, s: 20, l: 97 },
    },
  },
  {
    name: 'Forest Green',
    emoji: '🌿',
    dark: {
      primary: { h: 142, s: 76, l: 46 },
      primaryForeground: LABEL_DARK,
      background: { h: 150, s: 20, l: 7 },
    },
    light: {
      primary: { h: 142, s: 70, l: 40 },
      primaryForeground: LABEL_DARK,
      background: { h: 140, s: 20, l: 97 },
    },
  },
  {
    name: 'Sunset Orange',
    emoji: '🌅',
    dark: {
      primary: { h: 24, s: 95, l: 58 },
      primaryForeground: LABEL_DARK,
      background: { h: 20, s: 20, l: 8 },
    },
    light: {
      primary: { h: 24, s: 90, l: 50 },
      primaryForeground: LABEL_DARK,
      background: { h: 30, s: 20, l: 98 },
    },
  },
  {
    name: 'Amethyst Purple',
    emoji: '💜',
    dark: {
      primary: { h: 271, s: 80, l: 60 },
      primaryForeground: LABEL_LIGHT,
      background: { h: 270, s: 20, l: 7 },
    },
    light: {
      primary: { h: 271, s: 75, l: 50 },
      primaryForeground: LABEL_LIGHT,
      background: { h: 270, s: 15, l: 97 },
    },
  },
  {
    name: 'Rose Pink',
    emoji: '🌹',
    dark: {
      primary: { h: 344, s: 85, l: 60 },
      primaryForeground: LABEL_DARK,
      background: { h: 345, s: 20, l: 8 },
    },
    light: {
      primary: { h: 344, s: 80, l: 52 },
      primaryForeground: LABEL_LIGHT,
      background: { h: 350, s: 15, l: 97 },
    },
  },
  {
    name: 'Slate Mono',
    emoji: '⬜',
    dark: {
      primary: { h: 215, s: 25, l: 65 },
      primaryForeground: LABEL_DARK,
      background: { h: 220, s: 15, l: 9 },
    },
    light: {
      primary: { h: 215, s: 20, l: 40 },
      primaryForeground: LABEL_LIGHT,
      background: { h: 220, s: 10, l: 97 },
    },
  },
  {
    name: 'Teal Cyan',
    emoji: '🩵',
    dark: {
      primary: { h: 186, s: 80, l: 50 },
      primaryForeground: LABEL_DARK,
      background: { h: 200, s: 25, l: 7 },
    },
    light: {
      primary: { h: 186, s: 75, l: 40 },
      primaryForeground: LABEL_DARK,
      background: { h: 190, s: 20, l: 97 },
    },
  },
  {
    name: 'Ember Gold',
    emoji: '🔥',
    dark: {
      primary: { h: 45, s: 95, l: 55 },
      primaryForeground: LABEL_DARK,
      background: { h: 30, s: 20, l: 7 },
    },
    light: {
      primary: { h: 45, s: 90, l: 48 },
      primaryForeground: LABEL_DARK,
      background: { h: 40, s: 20, l: 97 },
    },
  },
];

const DEFAULT_PRESET = 'Ocean Blue (Default)';

// ─── Apply theme to DOM ────────────────────────────────────────────────────────

function hsl({ h, s, l }: HSLColor) {
  return `${h} ${s}% ${l}%`;
}

/** CSS colour for inline preview styles. */
function css(color: HSLColor, alpha?: number) {
  return alpha === undefined
    ? `hsl(${color.h} ${color.s}% ${color.l}%)`
    : `hsl(${color.h} ${color.s}% ${color.l}% / ${alpha})`;
}

function applyThemeVars(vars: ThemeVars, mode: 'dark' | 'light') {
  const isDark = mode === 'dark';

  // Inject <style> element
  const styleId = `fleet-theme-${mode}`;
  let style = document.getElementById(styleId) as HTMLStyleElement;
  if (!style) {
    style = document.createElement('style');
    style.id = styleId;
    document.head.appendChild(style);
  }

  style.textContent = `
    ${isDark ? '.dark' : '.light'} {
      --background: ${hsl(vars.background)};
      --foreground: ${hsl(vars.foreground)};
      --card: ${hsl(vars.card)};
      --card-foreground: ${hsl(vars.cardForeground)};
      --primary: ${hsl(vars.primary)};
      --primary-foreground: ${hsl(vars.primaryForeground)};
      --secondary: ${hsl(vars.secondary)};
      --muted: ${hsl(vars.muted)};
      --muted-foreground: ${hsl(vars.mutedForeground)};
      --border: ${hsl(vars.border)};
      --input: ${hsl(vars.border)};
      --accent: ${hsl(vars.accent)};
      --accent-foreground: ${hsl(vars.foreground)};
      --radius: ${vars.radius / 16}rem;
    }
  `;

  applyThemeFont(vars.fontSans);
}

// ─── Import parsing ────────────────────────────────────────────────────────────

function isHslColor(value: unknown): value is HSLColor {
  if (!value || typeof value !== 'object') return false;
  const record = value as Record<string, unknown>;
  return ['h', 's', 'l'].every(
    (key) => typeof record[key] === 'number' && Number.isFinite(record[key] as number),
  );
}

/** Reads an exported theme file; unknown or missing keys fall back to the defaults. */
function parseThemeFile(text: string): AppThemeState | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== 'object') return null;
  const { dark, light } = parsed as { dark?: unknown; light?: unknown };
  if (!dark || !light || typeof dark !== 'object' || typeof light !== 'object') return null;

  const merge = (base: ThemeVars, raw: Record<string, unknown>): ThemeVars | null => {
    if (!isHslColor(raw.background) || !isHslColor(raw.foreground) || !isHslColor(raw.primary)) {
      return null;
    }
    const out: Record<string, unknown> = { ...base };
    for (const key of Object.keys(base) as (keyof ThemeVars)[]) {
      const value = raw[key];
      if (key === 'radius') {
        if (typeof value === 'number' && Number.isFinite(value)) {
          out.radius = Math.min(24, Math.max(0, value));
        }
      } else if (key === 'fontSans') {
        if (typeof value === 'string' && value.trim()) out.fontSans = value;
      } else if (isHslColor(value)) {
        out[key] = { h: value.h, s: value.s, l: value.l };
      }
    }
    return out as unknown as ThemeVars;
  };

  const nextDark = merge(DEFAULT_DARK, dark as Record<string, unknown>);
  const nextLight = merge(DEFAULT_LIGHT, light as Record<string, unknown>);
  return nextDark && nextLight ? { dark: nextDark, light: nextLight } : null;
}

// ─── Color Slider ──────────────────────────────────────────────────────────────

/**
 * The native range input carries the value and keyboard support; it is transparent over a
 * gradient track, so the track shows the focus ring (focus-within) instead of the input.
 */
function ColorSlider({
  channel,
  colorLabel,
  value,
  min,
  max,
  unit,
  onChange,
  gradient,
}: {
  channel: 'Hue' | 'Saturation' | 'Lightness';
  colorLabel: string;
  value: number;
  min: number;
  max: number;
  unit: 'degrees' | 'percent';
  onChange: (v: number) => void;
  gradient?: string;
}) {
  const position = ((value - min) / (max - min)) * 100;
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between">
        <span className="text-xs text-muted-foreground" aria-hidden="true">
          {channel}
        </span>
        <span
          className="w-12 text-right font-mono text-xs font-semibold tabular-nums text-foreground"
          aria-hidden="true"
        >
          {value}
          {unit === 'degrees' ? '°' : '%'}
        </span>
      </div>
      <div className="relative flex h-5 items-center rounded-full focus-within:ring-2 focus-within:ring-ring focus-within:ring-offset-2 focus-within:ring-offset-background">
        <div
          aria-hidden="true"
          className="absolute inset-x-0 h-3 rounded-full border border-border/60"
          style={{ background: gradient }}
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute h-4 w-4 -translate-x-1/2 rounded-full border-2 border-white shadow-[0_0_0_1px_rgb(0_0_0/0.45)]"
          style={{ left: `${position}%` }}
        />
        <input
          type="range"
          min={min}
          max={max}
          value={value}
          onChange={(e) => onChange(Number(e.target.value))}
          aria-label={`${colorLabel} ${channel.toLowerCase()}`}
          aria-valuetext={`${value} ${unit}`}
          className="relative h-full w-full cursor-pointer opacity-0"
        />
      </div>
    </div>
  );
}

// ─── HSL Color Control ────────────────────────────────────────────────────────

function HSLControl({
  label,
  value,
  onChange,
}: {
  label: string;
  value: HSLColor;
  onChange: (c: HSLColor) => void;
}) {
  return (
    <fieldset className="space-y-2 rounded-xl border border-border bg-muted/30 p-3">
      <legend className="sr-only">{label}</legend>
      <div className="mb-1 flex items-center gap-2.5" aria-hidden="true">
        <div
          className="h-5 w-5 shrink-0 rounded-md border border-border/60 shadow-sm"
          style={{ background: css(value) }}
        />
        <span className="text-xs font-semibold text-foreground">{label}</span>
        <span className="ml-auto font-mono text-[11px] tabular-nums text-muted-foreground">
          hsl({value.h}, {value.s}%, {value.l}%)
        </span>
      </div>
      <ColorSlider
        channel="Hue"
        colorLabel={label}
        value={value.h}
        min={0}
        max={360}
        unit="degrees"
        onChange={(v) => onChange({ ...value, h: v })}
        gradient="linear-gradient(to right,hsl(0,90%,50%),hsl(60,90%,50%),hsl(120,90%,50%),hsl(180,90%,50%),hsl(240,90%,50%),hsl(300,90%,50%),hsl(360,90%,50%))"
      />
      <ColorSlider
        channel="Saturation"
        colorLabel={label}
        value={value.s}
        min={0}
        max={100}
        unit="percent"
        onChange={(v) => onChange({ ...value, s: v })}
        gradient={`linear-gradient(to right, hsl(${value.h},0%,${value.l}%), hsl(${value.h},100%,${value.l}%))`}
      />
      <ColorSlider
        channel="Lightness"
        colorLabel={label}
        value={value.l}
        min={0}
        max={100}
        unit="percent"
        onChange={(v) => onChange({ ...value, l: v })}
        gradient={`linear-gradient(to right, hsl(${value.h},${value.s}%,0%), hsl(${value.h},${value.s}%,50%), hsl(${value.h},${value.s}%,100%))`}
      />
    </fieldset>
  );
}

// ─── Live preview ─────────────────────────────────────────────────────────────

/**
 * A small mock screen drawn only with the edited colours, using real text for every pair the
 * contrast check measures, so admins can judge readability by eye before publishing.
 */
function ThemePreview({ vars }: { vars: ThemeVars }) {
  const smallRadius = `${vars.radius / 2}px`;
  return (
    <div
      role="group"
      aria-label="Theme preview"
      className="overflow-hidden border border-border shadow-sm"
      style={{
        background: css(vars.background),
        color: css(vars.foreground),
        borderRadius: `${vars.radius}px`,
        fontFamily: themeFontStack(vars.fontSans),
      }}
    >
      <div className="flex">
        {/* Mini sidebar */}
        <div
          aria-hidden="true"
          className="flex w-12 shrink-0 flex-col items-center gap-2 py-3"
          style={{
            background: css(vars.card),
            borderRight: `1px solid ${css(vars.border)}`,
          }}
        >
          <div
            className="h-5 w-5"
            style={{ background: css(vars.primary), borderRadius: `${Math.min(vars.radius, 8)}px` }}
          />
          {[0, 1, 2, 3].map((i) => (
            <div
              key={i}
              className="h-1.5 w-6 rounded-full"
              style={{
                background: i === 0 ? css(vars.primary) : css(vars.mutedForeground, 0.4),
              }}
            />
          ))}
        </div>

        {/* Content */}
        <div className="min-w-0 flex-1 space-y-3 p-3">
          <div>
            <p className="text-sm font-bold leading-tight">Fleet overview</p>
            <p className="text-xs" style={{ color: css(vars.mutedForeground) }}>
              Muted text · updated 5 min ago
            </p>
          </div>

          <div
            className="space-y-1 p-2.5"
            style={{
              background: css(vars.card),
              color: css(vars.cardForeground),
              border: `1px solid ${css(vars.border)}`,
              borderRadius: smallRadius,
            }}
          >
            <p className="text-xs font-semibold">Truck 12 · ABC-1234</p>
            <p className="text-xs" style={{ color: css(vars.mutedForeground) }}>
              Next PMS due in 320 km
            </p>
            <div className="flex flex-wrap items-center gap-1.5 pt-1">
              <span
                className="rounded-full px-2 py-0.5 text-[11px] font-semibold"
                style={{ background: css(vars.primary), color: css(vars.primaryForeground) }}
              >
                Active
              </span>
              <span
                className="rounded-full px-2 py-0.5 text-[11px] font-medium"
                style={{ background: css(vars.muted), color: css(vars.mutedForeground) }}
              >
                Pending
              </span>
            </div>
          </div>

          <p
            className="px-2 py-1 text-xs"
            style={{ background: css(vars.accent), borderRadius: smallRadius }}
          >
            Hovered row
          </p>

          <p className="text-xs leading-relaxed">
            Body text: vehicle operations, PMS scheduling and procurement.
          </p>

          <span
            className="inline-flex h-7 items-center px-3 text-xs font-semibold"
            style={{
              background: css(vars.primary),
              color: css(vars.primaryForeground),
              borderRadius: smallRadius,
            }}
          >
            Save changes
          </span>
        </div>
      </div>
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

type Section = 'presets' | 'colors' | 'typography' | 'layout';

const SECTIONS: TabItem<Section>[] = [
  { value: 'presets', label: 'Presets', icon: Palette },
  { value: 'colors', label: 'Colors', icon: Layers },
  { value: 'typography', label: 'Typography', icon: Type },
  { value: 'layout', label: 'Layout', icon: Sliders },
];

// Color entries for the Colors section
const COLOR_FIELDS: { key: keyof ThemeVars; label: string }[] = [
  { key: 'background', label: 'Background' },
  { key: 'foreground', label: 'Foreground Text' },
  { key: 'card', label: 'Card / Surface' },
  { key: 'primary', label: 'Primary Accent' },
  { key: 'primaryForeground', label: 'Primary Text' },
  { key: 'muted', label: 'Muted Surface' },
  { key: 'mutedForeground', label: 'Muted Text' },
  { key: 'border', label: 'Border / Divider' },
  { key: 'accent', label: 'Hover Accent' },
];

function initialPreset(): string | null {
  try {
    const savedDark = safeStorage.getItem('fleet_theme_vars_dark');
    if (!savedDark) return DEFAULT_PRESET;
    const parsed = JSON.parse(savedDark) as Partial<ThemeVars>;
    // Match by primary hue — a good enough fingerprint for the built-in presets
    const match = PRESETS.find(
      (p) =>
        p.dark?.primary &&
        (p.dark.primary as HSLColor).h === (parsed.primary as HSLColor | undefined)?.h,
    );
    return match ? match.name : null;
  } catch {
    return DEFAULT_PRESET;
  }
}

export function ThemeEditorPage() {
  const { theme: currentThemeMode, systemTheme, refreshTheme } = useTheme();
  const { currentUser } = useAuth();
  const isAdmin = currentUser?.role === 'system_admin' || currentUser?.role === 'admin';
  const { success: toastSuccess, error: toastError } = useToast();
  const publishLabel = isAdmin ? 'Publish to All Users' : 'Apply Preview';

  const [isSaving, setIsSaving] = useState(false);
  const [isResetting, setIsResetting] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [lastPublishedInfo, setLastPublishedInfo] = useState<{
    updatedBy?: string | null;
    updatedAt?: string | null;
  } | null>(() => {
    if (systemTheme) {
      return { updatedBy: systemTheme.updatedBy, updatedAt: systemTheme.updatedAt };
    }
    return null;
  });

  // ─── Saved (committed) theme state ────────────────────────────────────────
  // This is the ONLY state that writes to the real DOM / CSS variables.
  // It is updated exclusively when an admin publishes or resets, or when loaded from the DB.
  const [savedThemeState, setSavedThemeState] = useState<AppThemeState>(() => {
    if (systemTheme?.dark && systemTheme?.light) {
      return { dark: { ...systemTheme.dark }, light: { ...systemTheme.light } };
    }
    try {
      const savedDark = safeStorage.getItem('fleet_theme_vars_dark');
      const savedLight = safeStorage.getItem('fleet_theme_vars_light');
      return {
        dark: savedDark ? { ...DEFAULT_DARK, ...JSON.parse(savedDark) } : { ...DEFAULT_DARK },
        light: savedLight ? { ...DEFAULT_LIGHT, ...JSON.parse(savedLight) } : { ...DEFAULT_LIGHT },
      };
    } catch {
      return { dark: { ...DEFAULT_DARK }, light: { ...DEFAULT_LIGHT } };
    }
  });

  // ─── Local preview state ───────────────────────────────────────────────────
  // Drives ONLY the "Live Preview" panel. Never written to the DOM directly.
  const [themeState, setThemeState] = useState<AppThemeState>(() => ({
    dark: { ...savedThemeState.dark },
    light: { ...savedThemeState.light },
  }));

  // Preset of the published theme, and of the preview being edited.
  const [savedPreset, setSavedPreset] = useState<string | null>(initialPreset);
  const [appliedPreset, setAppliedPreset] = useState<string | null>(savedPreset);

  // Synchronize with database systemTheme when loaded
  useEffect(() => {
    if (systemTheme?.dark && systemTheme?.light) {
      setSavedThemeState({ dark: { ...systemTheme.dark }, light: { ...systemTheme.light } });
      setThemeState({ dark: { ...systemTheme.dark }, light: { ...systemTheme.light } });
      setLastPublishedInfo({
        updatedBy: systemTheme.updatedBy,
        updatedAt: systemTheme.updatedAt,
      });
      if (systemTheme.presetName) {
        setAppliedPreset(systemTheme.presetName);
        setSavedPreset(systemTheme.presetName);
      }
    }
  }, [systemTheme]);

  // Which palette is being edited. Local to the editor: switching it changes the preview only,
  // never the admin's own Dark/Light preference.
  const [editMode, setEditMode] = useState<'dark' | 'light'>(currentThemeMode);
  const [section, setSection] = useState<Section>('presets');

  // The font picker previews every font, so fetch them all once it is opened.
  useEffect(() => {
    if (section === 'typography') THEME_FONTS.forEach((font) => void loadThemeFont(font));
  }, [section]);

  // Preview vars – used only in the Live Preview panel
  const vars = themeState[editMode];

  // Apply saved theme to the real DOM (only reacts to COMMITTED state)
  useEffect(() => {
    applyThemeVars(savedThemeState.dark, 'dark');
    applyThemeVars(savedThemeState.light, 'light');
  }, [savedThemeState]);

  const isDirty = useMemo(
    () => JSON.stringify(themeState) !== JSON.stringify(savedThemeState),
    [themeState, savedThemeState],
  );

  // Warn before closing the tab with unpublished edits.
  useEffect(() => {
    if (!isDirty) return;
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [isDirty]);

  // ── Preview-only mutations (do NOT touch global DOM) ──────────────────────

  const updateVars = useCallback(
    (updates: Partial<ThemeVars>) => {
      setThemeState((prev) => ({
        ...prev,
        [editMode]: { ...prev[editMode], ...updates },
      }));
      setAppliedPreset(null);
    },
    [editMode],
  );

  const updateColor = useCallback(
    (key: keyof ThemeVars, value: HSLColor) => {
      updateVars({ [key]: value });
    },
    [updateVars],
  );

  const applyPreset = (preset: Preset) => {
    // Only updates the LOCAL preview state — does NOT affect the global UI
    setThemeState((prev) => ({
      dark: { ...prev.dark, ...preset.dark },
      light: { ...prev.light, ...preset.light },
    }));
    setAppliedPreset(preset.name);
  };

  /** Throws away unpublished edits; nothing is sent to the server. */
  const discardEdits = () => {
    setThemeState({ dark: { ...savedThemeState.dark }, light: { ...savedThemeState.light } });
    setAppliedPreset(savedPreset);
    toastSuccess('Unpublished edits discarded.');
  };

  /** Publishes the default theme for every user. State only changes once the server confirms. */
  const resetForAllUsers = async () => {
    setIsResetting(true);
    try {
      const res = await apiFetch('/api/theme/reset', { method: 'POST' });
      if (!res.ok) throw new Error('Failed to reset theme in database');
      const resetData = (await res.json()) as {
        dark: ThemeVars;
        light: ThemeVars;
        presetName?: string;
        updatedBy?: string;
        updatedAt?: string;
      };
      const preset = resetData.presetName || DEFAULT_PRESET;
      setThemeState({ dark: { ...resetData.dark }, light: { ...resetData.light } });
      setSavedThemeState({ dark: { ...resetData.dark }, light: { ...resetData.light } });
      setAppliedPreset(preset);
      setSavedPreset(preset);
      setLastPublishedInfo({
        updatedBy: resetData.updatedBy,
        updatedAt: resetData.updatedAt,
      });
      await refreshTheme();
      setConfirmReset(false);
      toastSuccess('Theme reset to the default for all users.');
    } catch {
      setConfirmReset(false);
      toastError("Couldn't reset the theme. Nothing was changed — please try again.");
    } finally {
      setIsResetting(false);
    }
  };

  const contrastIssues = useMemo(
    () => ({
      dark: findContrastIssues(themeState.dark),
      light: findContrastIssues(themeState.light),
    }),
    [themeState],
  );
  const contrastIssueCount = contrastIssues.dark.length + contrastIssues.light.length;
  const blockingIssueCount =
    contrastIssues.dark.filter(isBlockingIssue).length +
    contrastIssues.light.filter(isBlockingIssue).length;
  const [confirmLowContrast, setConfirmLowContrast] = useState(false);
  const contrastPanelRef = useRef<HTMLDivElement>(null);

  const requestSave = () => {
    if (isAdmin && blockingIssueCount > 0) {
      toastError(
        `Can't publish yet: ${blockingIssueCount} text colour ${
          blockingIssueCount === 1 ? 'pair is' : 'pairs are'
        } below ${MIN_PUBLISH_CONTRAST}:1. Fix the pairs marked "Must fix".`,
      );
      contrastPanelRef.current?.focus();
      return;
    }
    if (isAdmin && contrastIssueCount > 0) {
      setConfirmLowContrast(true);
      return;
    }
    void handleSave();
  };

  const handleSave = async () => {
    setConfirmLowContrast(false);
    if (!isAdmin) {
      toastError(
        'Permission denied: Only administrators can publish organization themes to the database.',
      );
      return;
    }

    setIsSaving(true);
    try {
      const res = await apiFetch('/api/theme', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          presetName: appliedPreset,
          dark: themeState.dark,
          light: themeState.light,
        }),
      });

      if (!res.ok) {
        const errorData = (await res.json().catch(() => ({}))) as { message?: string };
        throw new Error(errorData.message || 'Failed to save theme to database');
      }

      const saved = (await res.json()) as {
        updatedBy?: string | null;
        updatedAt?: string | null;
      };
      setSavedThemeState({ dark: { ...themeState.dark }, light: { ...themeState.light } });
      setSavedPreset(appliedPreset);
      safeStorage.setItem('fleet_theme_vars_dark', JSON.stringify(themeState.dark));
      safeStorage.setItem('fleet_theme_vars_light', JSON.stringify(themeState.light));
      setLastPublishedInfo({ updatedBy: saved.updatedBy, updatedAt: saved.updatedAt });
      await refreshTheme();
      toastSuccess('Organization theme published! Saved to database and applied to all users.');
    } catch (err: unknown) {
      const error = err as Error;
      toastError(error.message || 'Error saving theme');
    } finally {
      setIsSaving(false);
    }
  };

  const exportTheme = () => {
    const blob = new Blob([JSON.stringify(themeState, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'fleet-theme.json';
    a.click();
    URL.revokeObjectURL(url);
  };

  const fileInputRef = useRef<HTMLInputElement>(null);

  const importTheme = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      const next = parseThemeFile(String(ev.target?.result ?? ''));
      if (!next) {
        toastError(
          `"${file.name}" isn't a theme file. Choose a .json file exported from this editor.`,
        );
        return;
      }
      setThemeState(next);
      setAppliedPreset(null);
      toastSuccess('Preview updated — not yet published.');
    };
    reader.onerror = () => toastError(`Couldn't read "${file.name}".`);
    reader.readAsText(file);
  };

  const otherMode = editMode === 'dark' ? 'light' : 'dark';

  return (
    <div className="space-y-6">
      <PageHeader
        title="Theme Editor"
        icon={Palette}
        badge={
          <>
            <Badge variant="primary-soft">
              <Database aria-hidden="true" /> Database backed
            </Badge>
            {isDirty && <Badge variant="warning-soft">Unpublished changes</Badge>}
          </>
        }
        description={
          <>
            Customize the organization-wide visual identity — colors, fonts, spacing, and radius
            saved to the database.
            {lastPublishedInfo?.updatedAt && (
              <span className="block text-xs">
                Last published {new Date(lastPublishedInfo.updatedAt).toLocaleDateString()}
                {lastPublishedInfo.updatedBy ? ` by ${lastPublishedInfo.updatedBy}` : ''}
              </span>
            )}
          </>
        }
        actions={
          <>
            <input
              ref={fileInputRef}
              type="file"
              accept=".json,application/json"
              onChange={importTheme}
              className="hidden"
              tabIndex={-1}
              aria-hidden="true"
            />
            <Button
              variant="outline"
              onClick={() => fileInputRef.current?.click()}
              className="gap-2"
              aria-label="Import theme from a JSON file"
            >
              <Upload className="h-4 w-4" aria-hidden="true" />
              <span className="hidden sm:inline">Import</span>
            </Button>

            <Button
              variant="outline"
              onClick={exportTheme}
              className="gap-2"
              aria-label="Export theme as a JSON file"
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              <span className="hidden sm:inline">Export</span>
            </Button>

            {isDirty && (
              <Button
                variant="ghost"
                onClick={discardEdits}
                disabled={isSaving || isResetting}
                className="gap-2"
              >
                <Undo2 className="h-4 w-4" aria-hidden="true" />
                Discard edits
              </Button>
            )}

            {isAdmin && (
              <Button
                variant="outline"
                onClick={() => setConfirmReset(true)}
                disabled={isResetting || isSaving}
                className="gap-2"
                aria-label="Reset theme for all users"
              >
                <RotateCcw className="h-4 w-4" aria-hidden="true" />
                <span className="hidden sm:inline">Reset</span>
              </Button>
            )}

            <Button
              onClick={requestSave}
              loading={isSaving}
              disabled={isResetting}
              className="gap-2"
            >
              {!isSaving && <Globe className="h-4 w-4" aria-hidden="true" />}
              {isSaving ? 'Publishing…' : publishLabel}
            </Button>
          </>
        }
      />

      {/* Organization Scope Banner */}
      <section
        aria-labelledby="theme-scope-heading"
        className="flex flex-col justify-between gap-3 rounded-xl border border-border/70 bg-card/60 p-4 shadow-sm md:flex-row md:items-center"
      >
        <div className="flex items-start gap-3">
          <div className="mt-0.5 shrink-0 rounded-lg bg-primary/10 p-2 text-primary">
            <Globe className="h-5 w-5" aria-hidden="true" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 id="theme-scope-heading" className="text-sm font-semibold text-foreground">
                Organization-wide theme
              </h2>
              <Badge variant="neutral">Applies to all users</Badge>
            </div>
            <p className="mt-0.5 max-w-2xl text-xs text-muted-foreground">
              Visual styling changes published by an administrator are saved directly to the
              database and apply to every user in the organization.
              <span className="font-medium text-foreground">
                {' '}
                Individual users retain full control over their personal Dark vs. Light mode
                selection
              </span>
              .
            </p>
          </div>
        </div>
        {!isAdmin && (
          <div className="flex shrink-0 items-center gap-2 rounded-lg border border-warning/30 bg-warning/10 px-3 py-2 text-xs text-warning">
            <Info className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Preview mode: admin permissions are required to publish globally.</span>
          </div>
        )}
      </section>

      <div className="grid gap-6 lg:grid-cols-3">
        {/* Left: Controls */}
        <div className="min-w-0 space-y-4 lg:col-span-2">
          {contrastIssueCount > 0 && (
            <div
              ref={contrastPanelRef}
              tabIndex={-1}
              role="status"
              className={cn(
                'rounded-lg border p-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                blockingIssueCount > 0
                  ? 'border-destructive/40 bg-destructive/10'
                  : 'border-warning/40 bg-warning/10',
              )}
            >
              <p className="flex items-center gap-2 font-semibold">
                <AlertTriangle
                  className={cn(
                    'h-4 w-4 shrink-0',
                    blockingIssueCount > 0 ? 'text-destructive' : 'text-warning',
                  )}
                  aria-hidden="true"
                />
                {blockingIssueCount > 0
                  ? 'Some text is unreadable — fix it before publishing'
                  : 'Some text may be hard to read'}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                Text needs a contrast ratio of at least {AA_TEXT_CONTRAST}:1 against its surface
                (WCAG AA). Pairs below {MIN_PUBLISH_CONTRAST}:1 can't be published. Adjust these
                colours under Colors:
              </p>
              <ul className="mt-2 space-y-1 text-xs">
                {(['dark', 'light'] as const).flatMap((mode) =>
                  contrastIssues[mode].map((issue) => {
                    const blocking = isBlockingIssue(issue);
                    return (
                      <li key={`${mode}-${issue.label}`} className="flex justify-between gap-3">
                        <span>
                          <span className="capitalize">{mode} mode</span>: {issue.label}
                        </span>
                        <span className="flex shrink-0 items-center gap-2">
                          <span
                            className={cn(
                              'font-semibold',
                              blocking ? 'text-destructive' : 'text-warning',
                            )}
                          >
                            {blocking ? 'Must fix' : 'Low'}
                          </span>
                          <span className="font-mono font-semibold tabular-nums">
                            {formatRatio(issue.ratio)}
                          </span>
                        </span>
                      </li>
                    );
                  }),
                )}
              </ul>
            </div>
          )}

          {/* Mode switcher + section nav */}
          <div className="flex flex-wrap items-center gap-3">
            <SegmentedControl
              label="Colour mode being edited"
              size="sm"
              value={editMode}
              onValueChange={setEditMode}
              options={[
                { value: 'dark', label: 'Dark Mode', icon: Moon },
                { value: 'light', label: 'Light Mode', icon: Sun },
              ]}
            />
            <TabList
              items={SECTIONS}
              value={section}
              onValueChange={setSection}
              label="Theme editor sections"
              idBase="theme-editor"
              variant="pill"
            />
          </div>

          <div {...tabPanelProps('theme-editor', section)}>
            {/* ── Presets Section ── */}
            {section === 'presets' && (
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                {PRESETS.map((preset) => {
                  const pColor = preset.dark?.primary as HSLColor | undefined;
                  const pBg = preset.dark?.background as HSLColor | undefined;
                  const isActive = appliedPreset === preset.name;
                  return (
                    <button
                      key={preset.name}
                      type="button"
                      aria-pressed={isActive}
                      onClick={() => applyPreset(preset)}
                      className={cn(
                        'relative rounded-xl border p-3 text-left transition-[border-color,background-color,box-shadow] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background',
                        isActive
                          ? 'border-primary bg-primary/5 ring-2 ring-primary/30'
                          : 'border-border bg-card hover:border-primary/40',
                      )}
                    >
                      {isActive && (
                        <div className="absolute right-2 top-2 flex h-4 w-4 items-center justify-center rounded-full bg-primary">
                          <Check className="h-2.5 w-2.5 text-primary-foreground" aria-hidden="true" />
                        </div>
                      )}
                      {/* Color preview swatch */}
                      <div
                        aria-hidden="true"
                        className="relative mb-3 h-12 overflow-hidden rounded-lg"
                        style={{ background: pBg ? css(pBg) : '#0d0d0d' }}
                      >
                        {/* Primary color stripe */}
                        <div
                          className="absolute bottom-0 left-0 right-0 h-4 rounded-b-lg"
                          style={{ background: pColor ? css(pColor) : '#3b82f6' }}
                        />
                        {/* Accent dots */}
                        <div className="absolute left-2 top-2 flex gap-1">
                          {[0, -20, -40].map((offset) => (
                            <div
                              key={offset}
                              className="h-2 w-2 rounded-full opacity-80"
                              style={{
                                background: pColor
                                  ? `hsl(${pColor.h + offset}, ${pColor.s}%, ${Math.min(80, pColor.l + 15)}%)`
                                  : '#93c5fd',
                              }}
                            />
                          ))}
                        </div>
                      </div>
                      <p className="text-xs font-semibold text-foreground">
                        <span aria-hidden="true">{preset.emoji} </span>
                        {preset.name}
                      </p>
                    </button>
                  );
                })}
              </div>
            )}

            {/* ── Colors Section ── */}
            {section === 'colors' && (
              <div className="space-y-3">
                <p className="text-xs text-muted-foreground">
                  Editing:{' '}
                  <span className="font-semibold capitalize text-foreground">{editMode} mode</span>{' '}
                  — changes are previewed on the right and don't change your own theme.{' '}
                  {isAdmin ? (
                    <>
                      Click <span className="font-semibold text-foreground">{publishLabel}</span>{' '}
                      to apply them for everyone. Switch to {otherMode} mode above to edit that
                      palette too.
                    </>
                  ) : (
                    <>Only administrators can publish changes.</>
                  )}
                </p>
                <div className="grid gap-3 sm:grid-cols-2">
                  {COLOR_FIELDS.map(({ key, label }) => {
                    const val = vars[key] as HSLColor;
                    if (!val || typeof val === 'number' || typeof val === 'string') return null;
                    return (
                      <HSLControl
                        key={key}
                        label={label}
                        value={val}
                        onChange={(c) => updateColor(key, c)}
                      />
                    );
                  })}
                </div>
              </div>
            )}

            {/* ── Typography Section ── */}
            {section === 'typography' && (
              <div className="space-y-4">
                <p className="text-xs text-muted-foreground">
                  Select a font to apply across the entire app.
                </p>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  {THEME_FONTS.map((font) => {
                    const isActive = vars.fontSans === font;
                    return (
                      <button
                        key={font}
                        type="button"
                        aria-pressed={isActive}
                        onClick={() => updateVars({ fontSans: font })}
                        className={cn(
                          'rounded-xl border p-3 text-left transition-[border-color,background-color,box-shadow] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background',
                          isActive
                            ? 'border-primary bg-primary/5 ring-2 ring-primary/30'
                            : 'border-border bg-card hover:border-primary/40',
                        )}
                      >
                        {isActive && <Check className="mb-1 h-3 w-3 text-primary" aria-hidden="true" />}
                        <p
                          className="text-base font-semibold text-foreground"
                          style={{ fontFamily: themeFontStack(font) }}
                          aria-hidden="true"
                        >
                          Aa
                        </p>
                        <p className="mt-0.5 text-xs text-muted-foreground">{font}</p>
                      </button>
                    );
                  })}
                </div>

                {/* Font preview */}
                <div
                  className="space-y-2 rounded-xl border border-border bg-card p-5"
                  style={{ fontFamily: themeFontStack(vars.fontSans) }}
                >
                  <p className="text-sm text-muted-foreground">Font preview — {vars.fontSans}</p>
                  <p className="text-2xl font-bold text-foreground">Hulma Fleet Management</p>
                  <p className="text-base text-foreground">
                    Integrated vehicle operations, PMS scheduling, and procurement management.
                  </p>
                  <p className="text-sm text-muted-foreground">
                    The quick brown fox jumps over the lazy dog. 0123456789
                  </p>
                  <div className="flex flex-wrap gap-2 pt-1">
                    <span className="text-xs font-light text-muted-foreground">Light</span>
                    <span className="text-xs font-normal text-muted-foreground">Regular</span>
                    <span className="text-xs font-medium text-foreground">Medium</span>
                    <span className="text-xs font-semibold text-foreground">Semibold</span>
                    <span className="text-xs font-bold text-foreground">Bold</span>
                  </div>
                </div>
              </div>
            )}

            {/* ── Layout Section ── */}
            {section === 'layout' && (
              <div className="space-y-5">
                {/* Border Radius */}
                <div className="space-y-4 rounded-xl border border-border bg-card p-5">
                  <div className="flex justify-between">
                    <label
                      htmlFor="theme-editor-radius"
                      className="text-sm font-semibold text-foreground"
                    >
                      Border radius
                    </label>
                    <span className="font-mono text-sm tabular-nums text-primary" aria-hidden="true">
                      {vars.radius}px
                    </span>
                  </div>
                  <input
                    id="theme-editor-radius"
                    type="range"
                    min={0}
                    max={24}
                    step={1}
                    value={vars.radius}
                    aria-valuetext={`${vars.radius} pixels`}
                    onChange={(e) => updateVars({ radius: Number(e.target.value) })}
                    className="w-full accent-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
                  />
                  {/* Radius preview */}
                  <div className="flex flex-wrap gap-3" aria-hidden="true">
                    {[
                      'bg-primary/20 border border-primary/30',
                      'bg-secondary border border-border',
                      'bg-muted border border-border',
                    ].map((cls, i) => (
                      <div
                        key={i}
                        className={`flex h-14 w-20 items-center justify-center text-xs font-medium ${cls}`}
                        style={{ borderRadius: `${vars.radius}px` }}
                      >
                        {i === 0 ? 'Button' : i === 1 ? 'Card' : 'Input'}
                      </div>
                    ))}
                  </div>
                  {/* Radius presets */}
                  <div className="flex flex-wrap gap-2" role="group" aria-label="Radius presets">
                    {[0, 4, 6, 8, 12, 16].map((r) => (
                      <button
                        key={r}
                        type="button"
                        aria-pressed={vars.radius === r}
                        onClick={() => updateVars({ radius: r })}
                        className={cn(
                          'h-8 border px-2.5 text-xs tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background',
                          vars.radius === r
                            ? 'border-primary bg-primary text-primary-foreground'
                            : 'border-border text-muted-foreground hover:border-primary/40 hover:text-foreground',
                        )}
                        style={{ borderRadius: `${r}px` }}
                      >
                        {r}px
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Right: Live Preview Panel */}
        <section aria-labelledby="theme-preview-heading" className="min-w-0 space-y-3">
          <h2 id="theme-preview-heading" className="text-sm font-semibold text-foreground">
            Live preview{' '}
            <span className="font-normal capitalize text-muted-foreground">· {editMode} mode</span>
          </h2>

          <ThemePreview vars={vars} />

          {/* Color palette swatch row */}
          <div className="rounded-xl border border-border bg-card p-3">
            <p className="mb-2 text-xs font-semibold text-muted-foreground">Palette</p>
            <ul className="flex flex-wrap gap-1.5">
              {COLOR_FIELDS.map(({ key, label }) => {
                const val = vars[key] as HSLColor;
                if (!val || typeof val === 'number' || typeof val === 'string') return null;
                return (
                  <li key={key} title={label}>
                    <span
                      role="img"
                      aria-label={`${label}: hsl(${val.h}, ${val.s}%, ${val.l}%)`}
                      className="block h-6 w-6 rounded-md border border-border/40 shadow-sm"
                      style={{ background: css(val) }}
                    />
                  </li>
                );
              })}
            </ul>
          </div>

          {/* Current values */}
          <div className="space-y-1.5 rounded-xl border border-border bg-card p-3">
            <p className="text-xs font-semibold text-muted-foreground">Current settings</p>
            <dl className="space-y-1 text-xs">
              <div className="flex justify-between gap-3">
                <dt className="text-muted-foreground">Font</dt>
                <dd className="font-medium text-foreground">{vars.fontSans}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-muted-foreground">Border radius</dt>
                <dd className="font-mono tabular-nums text-foreground">{vars.radius}px</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-muted-foreground">Primary</dt>
                <dd className="font-mono tabular-nums text-foreground">
                  hsl({vars.primary.h}, {vars.primary.s}%, {vars.primary.l}%)
                </dd>
              </div>
              {appliedPreset && (
                <div className="flex justify-between gap-3">
                  <dt className="text-muted-foreground">Preset</dt>
                  <dd className="text-right font-medium text-foreground">{appliedPreset}</dd>
                </div>
              )}
            </dl>
          </div>
        </section>
      </div>

      <ConfirmDialog
        open={confirmLowContrast}
        onOpenChange={setConfirmLowContrast}
        onConfirm={handleSave}
        variant="warning"
        title="Publish a theme with low-contrast text?"
        description={`${contrastIssueCount} text colour ${contrastIssueCount === 1 ? 'pair is' : 'pairs are'} below ${AA_TEXT_CONTRAST}:1, so some users may struggle to read them. The list is shown above the editor.`}
        confirmText="Publish anyway"
        cancelText="Keep editing"
        isLoading={isSaving}
      />

      <ConfirmDialog
        open={confirmReset}
        onOpenChange={setConfirmReset}
        onConfirm={resetForAllUsers}
        variant="destructive"
        icon={RotateCcw}
        title="Reset theme for all users?"
        description={`This publishes the default "${DEFAULT_PRESET}" theme for every user in the organization right away and replaces the current published theme.${
          isDirty
            ? ' Your unpublished edits will also be lost; to undo only those, use "Discard edits" instead.'
            : ''
        }`}
        confirmText="Reset for all users"
        cancelText="Cancel"
        isLoading={isResetting}
      />
    </div>
  );
}
