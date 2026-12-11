export interface ThemePreset {
  id: string;
  name: string;
  hex: string;
  hoverHex: string;
}

/** Curated low-saturation Morandi / natural accent palettes */
export const THEME_PRESETS: ThemePreset[] = [
  { id: "sage", name: "霧苔綠", hex: "#4E6E62", hoverHex: "#3F5B50" },
  { id: "slate", name: "莫蘭迪藍", hex: "#546A7B", hoverHex: "#445766" },
  { id: "terracotta", name: "暖陶棕", hex: "#9A6B5A", hoverHex: "#825747" },
  { id: "oat", name: "燕麥咖", hex: "#827362", hoverHex: "#6D5F50" },
  { id: "mauve", name: "煙燻紫", hex: "#76677E", hoverHex: "#625469" },
  { id: "charcoal", name: "石墨灰", hex: "#4B5056", hoverHex: "#3A3E43" },
];

export const DEFAULT_THEME_HEX = THEME_PRESETS[0].hex;
export const THEME_STORAGE_KEY = "split_ledger_theme_hex";

function hexToRgb(hex: string): { r: number; g: number; b: number } | null {
  const clean = hex.replace("#", "").trim();
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return null;
  return {
    r: parseInt(clean.slice(0, 2), 16),
    g: parseInt(clean.slice(2, 4), 16),
    b: parseInt(clean.slice(4, 6), 16),
  };
}

function darkenHex(hex: string, amount = 0.14): string {
  const rgb = hexToRgb(hex);
  if (!rgb) return hex;
  const f = 1 - amount;
  const toHex = (n: number) =>
    Math.max(0, Math.min(255, Math.round(n * f)))
      .toString(16)
      .padStart(2, "0");
  return `#${toHex(rgb.r)}${toHex(rgb.g)}${toHex(rgb.b)}`;
}

export function applyThemeColor(hex: string): void {
  if (typeof document === "undefined") return;
  const rgb = hexToRgb(hex);
  if (!rgb) return;
  const root = document.documentElement;
  root.style.setProperty("--brand", hex);
  root.style.setProperty("--brand-hover", darkenHex(hex, 0.14));
  root.style.setProperty("--brand-soft", `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, 0.13)`);
  root.style.setProperty("--brand-ink", hex);
  try {
    localStorage.setItem(THEME_STORAGE_KEY, hex);
  } catch {
    // ignore storage quota errors
  }
}

export function loadSavedThemeColor(): string {
  if (typeof window === "undefined") return DEFAULT_THEME_HEX;
  try {
    const saved = localStorage.getItem(THEME_STORAGE_KEY);
    if (saved && /^#[0-9a-fA-F]{6}$/.test(saved)) return saved;
  } catch {
    // ignore
  }
  return DEFAULT_THEME_HEX;
}
