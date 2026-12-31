/** OKLCH helpers for deriving accessible palettes. No DOM access, so this file is unit tested. */

export interface Oklch {
  l: number;
  c: number;
  h: number;
}
export type Rgb = [number, number, number];

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const encode = (x: number) => (x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055);
const decode = (x: number) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4);

function toLinear({ l, c, h }: Oklch): Rgb {
  const r = (h * Math.PI) / 180;
  const a = c * Math.cos(r);
  const b = c * Math.sin(r);
  const L = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const M = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const S = (l - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    4.0767416621 * L - 3.3077115913 * M + 0.2309699292 * S,
    -1.2684380046 * L + 2.6097574011 * M - 0.3413193965 * S,
    -0.0041960863 * L - 0.7034186147 * M + 1.707614701 * S,
  ];
}

/** Lowers chroma until the color fits in sRGB, keeping lightness and hue. */
export function fitGamut(color: Oklch): Oklch {
  const fits = (c: number) => toLinear({ ...color, c }).every((x) => x >= -0.0005 && x <= 1.0005);
  if (fits(color.c)) return color;
  let lo = 0;
  let hi = color.c;
  for (let i = 0; i < 18; i++) {
    const mid = (lo + hi) / 2;
    if (fits(mid)) lo = mid;
    else hi = mid;
  }
  return { ...color, c: lo };
}

/** sRGB channels from 0 to 1, ready for shader uniforms. */
export function toRgb(color: Oklch): Rgb {
  return toLinear(fitGamut(color)).map((x) => encode(clamp01(x))) as Rgb;
}

export function hexToOklch(hex: string): Oklch {
  const n = parseInt(hex.slice(1), 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => decode(v / 255));
  const L = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const M = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const S = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const l = 0.2104542553 * L + 0.793617785 * M - 0.0040720468 * S;
  const a = 1.9779984951 * L - 2.428592205 * M + 0.4505937099 * S;
  const bb = 0.0259040371 * L + 0.7827717662 * M - 0.808675766 * S;
  return { l, c: Math.hypot(a, bb), h: ((Math.atan2(bb, a) * 180) / Math.PI + 360) % 360 };
}

export function toHex(color: Oklch): string {
  return "#" + toRgb(color).map((x) => Math.round(x * 255).toString(16).padStart(2, "0")).join("");
}

function luminance(color: Oklch): number {
  const [r, g, b] = toRgb(color).map(decode);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG contrast ratio. */
export function contrast(a: Oklch, b: Oklch): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** Moves lightness toward white (1) or black (-1) until the color reads on `bg`. */
export function ensureContrast(color: Oklch, bg: Oklch, min: number, direction: 1 | -1): Oklch {
  let next = fitGamut(color);
  for (let i = 0; i < 100 && contrast(next, bg) < min; i++) {
    next = fitGamut({ ...color, l: clamp01(next.l + direction * 0.01) });
  }
  return next;
}

export function css({ l, c, h }: Oklch, alpha?: number): string {
  const base = `${+l.toFixed(4)} ${+c.toFixed(4)} ${+h.toFixed(2)}`;
  return alpha === undefined ? `oklch(${base})` : `oklch(${base} / ${alpha})`;
}
