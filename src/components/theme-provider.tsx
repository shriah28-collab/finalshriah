import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { useGlobalPreferences } from './global-preferences-provider';
import {
  THEMES,
  DEFAULT_THEME_ID,
  DEFAULT_OPTIONS,
  RADIUS_MAP,
  V2_VARS,
  getTheme,
  getPalette,
  type ThemeDef,
  type ThemeOptions,
} from "@/lib/themes";

type Theme = "light" | "dark";

type Ctx = {
  // Legacy API (kept for backward compat with existing code)
  theme: Theme;
  toggle: () => void;
  // New API
  themeId: string;
  setThemeId: (id: string) => void;
  themes: ThemeDef[];
  options: ThemeOptions;
  setOptions: (next: Partial<ThemeOptions>) => void;
  resetOptions: () => void;
};

const ThemeCtx = createContext<Ctx>({
  theme: "dark",
  toggle: () => {},
  themeId: DEFAULT_THEME_ID,
  setThemeId: () => {},
  themes: THEMES,
  options: DEFAULT_OPTIONS,
  setOptions: () => {},
  resetOptions: () => {},
});

const STORAGE_THEME = "theme-id-v1";
const STORAGE_OPTIONS = "theme-options-v1";
const STORAGE_LEGACY = "theme"; // legacy light/dark key

function applyTheme(themeId: string, options: ThemeOptions, ui: 'classic' | 'new' = 'classic', paletteId = 'default') {
  if (typeof document === "undefined") return;
  const def = getTheme(themeId);
  const root = document.documentElement;

  // mode class for any code/styles relying on .dark
  root.classList.toggle("dark", def.mode === "dark");

  // Apply CSS variable overrides
  for (const [k, v] of Object.entries(def.vars)) {
    root.style.setProperty(k, v);
  }

  // Apply option-derived variables
  root.style.setProperty("--radius", RADIUS_MAP[options.rounded]);

  // New UI: override palette + flag the document so the v2 stylesheet applies
  if (ui === "new") {
    for (const [k, v] of Object.entries(V2_VARS[def.mode === "dark" ? "dark" : "light"])) root.style.setProperty(k, v);
    root.setAttribute("data-ui", "v2");
  } else {
    root.removeAttribute("data-ui");
  }
  // Colour palette (light mode only). Applied last so it wins over the base and New UI colours.
  if (def.mode === "light" && paletteId !== "default") {
    for (const [k, v] of Object.entries(getPalette(paletteId).vars)) root.style.setProperty(k, v);
    root.setAttribute("data-palette", paletteId);
  } else {
    root.removeAttribute("data-palette");
  }
  try { localStorage.setItem("ui-version", ui); } catch { /* ignore */ }

  // Compact mode shrinks base spacing/typography slightly
  root.classList.toggle("ui-compact", options.compact);
  root.classList.toggle("ui-no-glass", !options.glass);
  root.classList.remove("motion-off", "motion-subtle", "motion-full");
  root.classList.add(`motion-${options.motion}`);

  // Smooth color transition
  root.style.setProperty("transition", "background-color 250ms ease, color 250ms ease");
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const preferences = useGlobalPreferences();
  const [systemDark, setSystemDark] = useState(false);
  const [preview, setPreview] = useState<Partial<typeof preferences.user.appearance> | null>(null);
  const appearance = { ...preferences.user.appearance, ...preview };
  const dark = appearance.mode === 'dark' || (appearance.mode === 'system' && systemDark);
  const themeId = dark ? 'emerald-dark' : DEFAULT_THEME_ID;
  const options: ThemeOptions = { ...DEFAULT_OPTIONS, compact: appearance.compact, motion: appearance.motion };
  useEffect(() => { setPreview(null); }, [preferences.user.appearance]);
  useEffect(() => {
    const media = matchMedia('(prefers-color-scheme: dark)');
    setSystemDark(media.matches);
    const changed = () => setSystemDark(media.matches);
    media.addEventListener('change', changed);
    return () => media.removeEventListener('change', changed);
  }, []);
  useEffect(() => { applyTheme(themeId, options, appearance.ui ?? 'classic', appearance.palette ?? 'default'); }, [themeId, options.compact, options.motion, appearance.ui, appearance.palette]);
  const value = useMemo<Ctx>(() => ({
    theme: dark ? 'dark' : 'light',
    toggle: () => setPreview({ mode: dark ? 'light' : 'dark' }),
    themeId,
    setThemeId: id => setPreview({ mode: getTheme(id).mode }),
    themes: THEMES, options,
    setOptions: next => setPreview(previous => ({ ...previous, ...(next.compact === undefined ? {} : { compact: next.compact }), ...(next.motion === undefined ? {} : { motion: next.motion }) })),
    resetOptions: () => setPreview(null),
  }), [dark, themeId, options.compact, options.motion]);

  return <ThemeCtx.Provider value={value}>{children}</ThemeCtx.Provider>;
}

export const useTheme = () => useContext(ThemeCtx);
