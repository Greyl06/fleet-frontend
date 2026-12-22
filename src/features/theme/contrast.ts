/**
 * WCAG 2.x contrast checks for Theme Editor colours.
 * Normal-size text needs a ratio of at least 4.5:1 (success criterion 1.4.3, level AA).
 */
export interface HslColor {
  h: number;
  s: number;
  l: number;
}

export const AA_TEXT_CONTRAST = 4.5;
/**
 * Below this ratio text is unreadable for many users (it fails even the large-text AA level),
 * so the Theme Editor refuses to publish it. Between this and AA it warns and asks to confirm.
 */
export const MIN_PUBLISH_CONTRAST = 3;

function hslToRgb({ h, s, l }: HslColor): [number, number, number] {
  const sat = Math.min(Math.max(s, 0), 100) / 100;
  const light = Math.min(Math.max(l, 0), 100) / 100;
  const hue = ((h % 360) + 360) % 360;
  const k = (n: number) => (n + hue / 30) % 12;
  const a = sat * Math.min(light, 1 - light);
  const f = (n: number) => light - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1));
  return [f(0), f(8), f(4)];
}

function relativeLuminance(color: HslColor): number {
  const [r, g, b] = hslToRgb(color).map((channel) =>
    channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4,
  );
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Contrast ratio between two colours, from 1 (identical) to 21 (black on white). */
export function contrastRatio(a: HslColor, b: HslColor): number {
  const [light, dark] = [relativeLuminance(a), relativeLuminance(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
}

export interface ContrastColors {
  background: HslColor;
  foreground: HslColor;
  card: HslColor;
  cardForeground: HslColor;
  primary: HslColor;
  primaryForeground: HslColor;
  muted: HslColor;
  mutedForeground: HslColor;
  accent: HslColor;
}

export interface ContrastIssue {
  label: string;
  ratio: number;
}

/** Text/surface pairs the app actually renders; accent hover text uses the foreground colour. */
const TEXT_PAIRS: { label: string; text: keyof ContrastColors; surface: keyof ContrastColors }[] = [
  { label: 'Foreground text on background', text: 'foreground', surface: 'background' },
  { label: 'Card text on card / surface', text: 'cardForeground', surface: 'card' },
  { label: 'Primary text on primary accent', text: 'primaryForeground', surface: 'primary' },
  { label: 'Muted text on background', text: 'mutedForeground', surface: 'background' },
  { label: 'Muted text on card / surface', text: 'mutedForeground', surface: 'card' },
  { label: 'Muted text on muted surface', text: 'mutedForeground', surface: 'muted' },
  { label: 'Foreground text on hover accent', text: 'foreground', surface: 'accent' },
];

/** Pairs below the AA ratio for normal text, worst first. */
export function findContrastIssues(colors: ContrastColors): ContrastIssue[] {
  return TEXT_PAIRS.map(({ label, text, surface }) => ({
    label,
    ratio: contrastRatio(colors[text], colors[surface]),
  }))
    .filter((pair) => pair.ratio < AA_TEXT_CONTRAST)
    .sort((a, b) => a.ratio - b.ratio);
}

/** True when a pair is too low to publish at all (below MIN_PUBLISH_CONTRAST). */
export function isBlockingIssue(issue: ContrastIssue): boolean {
  return issue.ratio < MIN_PUBLISH_CONTRAST;
}

export function formatRatio(ratio: number): string {
  return `${(Math.floor(ratio * 10) / 10).toFixed(1)}:1`;
}
