/**
 * Self-hosted fonts for the app and the Theme Editor.
 *
 * Inter (UI text) and JetBrains Mono (numbers, codes) ship with the main bundle; see main.tsx.
 * The other Theme Editor fonts are separate chunks fetched only when a theme selects them,
 * so no request leaves the app's own origin and the CSP needs no third-party font hosts.
 */
interface ThemeFont {
  /** CSS font-family value the font's @font-face rules register. */
  family: string;
  load: () => Promise<unknown>;
}

const loaded = () => Promise.resolve();

const THEME_FONT_FACES: Record<string, ThemeFont> = {
  Inter: { family: "'Inter Variable'", load: loaded },
  Outfit: { family: "'Outfit Variable'", load: () => import('@fontsource-variable/outfit') },
  'Plus Jakarta Sans': {
    family: "'Plus Jakarta Sans Variable'",
    load: () => import('@fontsource-variable/plus-jakarta-sans'),
  },
  'DM Sans': { family: "'DM Sans Variable'", load: () => import('@fontsource-variable/dm-sans') },
  Geist: { family: "'Geist Variable'", load: () => import('@fontsource-variable/geist') },
  Roboto: { family: "'Roboto Variable'", load: () => import('@fontsource-variable/roboto') },
  Poppins: {
    family: "'Poppins'",
    load: () =>
      Promise.all([
        import('@fontsource/poppins/300.css'),
        import('@fontsource/poppins/400.css'),
        import('@fontsource/poppins/500.css'),
        import('@fontsource/poppins/600.css'),
        import('@fontsource/poppins/700.css'),
      ]),
  },
  Nunito: { family: "'Nunito Variable'", load: () => import('@fontsource-variable/nunito') },
};

/** Font names the Theme Editor offers, in display order. */
export const THEME_FONTS = Object.keys(THEME_FONT_FACES);

const SANS_FALLBACK = "ui-sans-serif, system-ui, -apple-system, 'Segoe UI', sans-serif";

/** A full font-family stack for a theme font name (unknown names fall back to the system font). */
export function themeFontStack(name: string): string {
  const face = THEME_FONT_FACES[name];
  return face ? `${face.family}, ${SANS_FALLBACK}` : SANS_FALLBACK;
}

const pending = new Map<string, Promise<unknown>>();

/** Fetches a theme font's files once; failures are ignored because the fallback stack still renders. */
export function loadThemeFont(name: string): Promise<unknown> {
  const face = THEME_FONT_FACES[name];
  if (!face) return Promise.resolve();
  let request = pending.get(name);
  if (!request) {
    request = face.load().catch(() => {
      pending.delete(name);
    });
    pending.set(name, request);
  }
  return request;
}

/** Applies a theme font to the whole document, loading it first if needed. */
export function applyThemeFont(name: string): void {
  void loadThemeFont(name);
  const stack = themeFontStack(name);
  document.documentElement.style.setProperty('--font-sans', stack);
  document.body.style.fontFamily = stack;
}
