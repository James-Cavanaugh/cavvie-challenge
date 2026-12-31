import { contrast, css, ensureContrast, fitGamut, hexToOklch, type Oklch } from "./color";

export type PaletteId = "lime" | "emerald" | "ocean" | "arctic" | "sunset" | "violet" | "crimson" | "mono";
export type Mode = "dark" | "light";

export interface Palette {
  id: PaletteId;
  name: string;
  brand: Oklch;
}

export const PALETTES: Palette[] = [
  { id: "lime", name: "Original lime", brand: { l: 0.88, c: 0.175, h: 113 } },
  { id: "emerald", name: "Emerald", brand: { l: 0.79, c: 0.165, h: 158 } },
  { id: "ocean", name: "Ocean blue", brand: { l: 0.72, c: 0.145, h: 248 } },
  { id: "arctic", name: "Arctic cyan", brand: { l: 0.86, c: 0.105, h: 208 } },
  { id: "sunset", name: "Sunset orange", brand: { l: 0.77, c: 0.165, h: 52 } },
  { id: "violet", name: "Violet", brand: { l: 0.73, c: 0.155, h: 298 } },
  { id: "crimson", name: "Crimson", brand: { l: 0.68, c: 0.195, h: 12 } },
  { id: "mono", name: "Monochrome", brand: { l: 0.93, c: 0, h: 0 } },
];

/** The accent, lifted if needed so fills never sink into the dark ground. */
export function brandFor(palette: PaletteId | "custom", custom: string): Oklch {
  if (palette !== "custom") return PALETTES.find((p) => p.id === palette)!.brand;
  const picked = hexToOklch(custom);
  return fitGamut({ ...picked, l: Math.min(0.94, Math.max(0.68, picked.l)) });
}

const hueGap = (a: number, b: number) => Math.abs(((a - b + 540) % 360) - 180);

/**
 * Custom properties for a palette. Lime returns nothing: tokens.css is its source of truth.
 * Category hues are never touched, so activity colors keep their meaning in every palette.
 */
export function paletteVars(palette: PaletteId | "custom", custom: string, mode: Mode): Record<string, string> {
  if (palette === "lime") return {};
  const brand = brandFor(palette, custom);
  const { h } = brand;
  const tint = Math.min(1, brand.c / 0.12);
  const n = (l: number, c: number): Oklch => ({ l, c: c * tint, h });
  const dark = mode === "dark";
  const surface = dark ? n(0.205, 0.006) : { l: 1, c: 0, h };
  const raised = dark ? n(0.25, 0.008) : n(0.935, 0.006);

  const darkText: Oklch = { l: 0.18, c: 0.03 * tint, h };
  const white: Oklch = { l: 0.99, c: 0, h };
  const onBrand = contrast(darkText, brand) >= contrast(white, brand) ? darkText : white;
  const text = ensureContrast(dark ? brand : { ...brand, l: Math.min(brand.l, 0.52) }, raised, 4.5, dark ? 1 : -1);
  const ramp = (l: number, k: number) => css(fitGamut({ l, c: brand.c * k, h }));

  const vars: Record<string, string> = {
    "--ground": css(dark ? n(0.155, 0.004) : n(0.965, 0.005)),
    "--surface": css(surface),
    "--surface-raised": css(raised),
    "--surface-high": css(dark ? n(0.3, 0.01) : n(0.9, 0.008)),
    "--line": css(dark ? n(0.29, 0.008) : n(0.89, 0.006)),
    "--line-strong": css(dark ? n(0.54, 0.012) : n(0.6, 0.012)),
    "--ink": css(dark ? n(0.97, 0.004) : n(0.2, 0.012)),
    "--ink-secondary": css(dark ? n(0.82, 0.008) : n(0.36, 0.012)),
    "--ink-muted": css(dark ? n(0.68, 0.01) : n(0.48, 0.012)),
    "--volt": css(brand),
    "--volt-hover": css(fitGamut({ l: Math.min(0.97, brand.l + 0.04), c: brand.c * 0.91, h })),
    "--volt-press": css(fitGamut({ l: brand.l - 0.05, c: brand.c * 0.97, h })),
    "--volt-text": css(text),
    "--volt-soft": css(brand, dark ? 0.14 : 0.2),
    "--volt-soft-strong": css(brand, dark ? 0.24 : 0.36),
    "--on-volt": css(onBrand),
    "--heat-0": css(raised),
    "--heat-1": ramp(dark ? 0.38 : 0.87, dark ? 0.45 : 0.4),
    "--heat-2": ramp(dark ? 0.51 : 0.77, 0.68),
    "--heat-3": ramp(dark ? 0.64 : 0.65, 0.86),
    "--heat-4": dark ? css(brand) : ramp(0.5, 0.95),
  };
  // Streaks stay a separate color from an orange accent.
  if (hueGap(h, 58) < 24 && tint > 0.5) vars["--ember"] = dark ? "oklch(0.86 0.15 92)" : "oklch(0.52 0.11 85)";
  return vars;
}
