/**
 * Status tones backed by design tokens (index.css). Use these instead of raw palette
 * classes such as `text-amber-400`, which fail contrast in light mode and ignore the Theme Editor.
 * Every pair here is >= 4.5:1 in both themes.
 */
export type Tone = 'neutral' | 'primary' | 'success' | 'warning' | 'danger' | 'info';

/** Tinted chip / banner: border + 10% fill + readable text. */
export const TONE_SOFT: Record<Tone, string> = {
  neutral: 'border-border bg-muted text-muted-foreground',
  primary: 'border-primary/30 bg-primary/10 text-primary',
  success: 'border-success/30 bg-success/10 text-success',
  warning: 'border-warning/30 bg-warning/10 text-warning',
  danger: 'border-destructive/30 bg-destructive/10 text-destructive',
  info: 'border-info/30 bg-info/10 text-info',
};

/** Text (or icon) colour on a normal surface. */
export const TONE_TEXT: Record<Tone, string> = {
  neutral: 'text-muted-foreground',
  primary: 'text-primary',
  success: 'text-success',
  warning: 'text-warning',
  danger: 'text-destructive',
  info: 'text-info',
};

/** Solid fill with its paired foreground. */
export const TONE_SOLID: Record<Tone, string> = {
  neutral: 'bg-muted-foreground text-background',
  primary: 'bg-primary text-primary-foreground',
  success: 'bg-success text-success-foreground',
  warning: 'bg-warning text-warning-foreground',
  danger: 'bg-destructive text-destructive-foreground',
  info: 'bg-info text-info-foreground',
};

/** Thin accent bar / dot. */
export const TONE_BAR: Record<Tone, string> = {
  neutral: 'bg-muted-foreground',
  primary: 'bg-primary',
  success: 'bg-success',
  warning: 'bg-warning',
  danger: 'bg-destructive',
  info: 'bg-info',
};

/**
 * Categorical hues (roles, modules) that must be told apart rather than mean a status.
 * Light text is the -700 shade, dark text the -300 shade, both >= 4.5:1 on their 15% tint.
 * The strings are literal so Tailwind generates them.
 */
export const HUE_SOFT: Record<string, string> = {
  slate: 'bg-slate-500/15 text-slate-700 dark:text-slate-300 border-slate-500/30',
  gray: 'bg-gray-500/15 text-gray-700 dark:text-gray-300 border-gray-500/30',
  red: 'bg-red-500/15 text-red-700 dark:text-red-300 border-red-500/30',
  rose: 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/30',
  pink: 'bg-pink-500/15 text-pink-700 dark:text-pink-300 border-pink-500/30',
  fuchsia: 'bg-fuchsia-500/15 text-fuchsia-700 dark:text-fuchsia-300 border-fuchsia-500/30',
  purple: 'bg-purple-500/15 text-purple-700 dark:text-purple-300 border-purple-500/30',
  violet: 'bg-violet-500/15 text-violet-700 dark:text-violet-300 border-violet-500/30',
  indigo: 'bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border-indigo-500/30',
  blue: 'bg-blue-500/15 text-blue-700 dark:text-blue-300 border-blue-500/30',
  sky: 'bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-500/30',
  cyan: 'bg-cyan-500/15 text-cyan-700 dark:text-cyan-300 border-cyan-500/30',
  teal: 'bg-teal-500/15 text-teal-700 dark:text-teal-300 border-teal-500/30',
  emerald: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30',
  green: 'bg-green-500/15 text-green-700 dark:text-green-300 border-green-500/30',
  lime: 'bg-lime-500/15 text-lime-700 dark:text-lime-300 border-lime-500/30',
  yellow: 'bg-yellow-500/15 text-yellow-800 dark:text-yellow-300 border-yellow-500/30',
  amber: 'bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-500/30',
  orange: 'bg-orange-500/15 text-orange-700 dark:text-orange-300 border-orange-500/30',
};

const HUE_IN_CLASS = /\b(?:bg|text|border)-([a-z]+)-\d{2,3}\b/;

/**
 * Makes a stored colour class string (e.g. a role colour saved as
 * `bg-violet-500/20 text-violet-400 border-violet-500/30`) readable in both themes.
 * Unknown strings are returned unchanged.
 */
export function readableHueClasses(classes: string | undefined | null): string {
  if (!classes) return HUE_SOFT.slate;
  const hue = HUE_IN_CLASS.exec(classes)?.[1];
  return (hue && HUE_SOFT[hue]) || classes;
}
