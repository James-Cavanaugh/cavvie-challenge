// WCAG contrast for key token pairs, both themes. Reads values from tokens.css.
import { readFileSync } from "node:fs";
const css = readFileSync(new URL("../src/styles/tokens.css", import.meta.url), "utf8");
const block = (sel) => {
  const m = css.match(new RegExp(sel.replace(/[[\]"]/g, (c) => "\\" + c) + "\\s*\\{([^}]*)\\}"));
  return Object.fromEntries([...m[1].matchAll(/--([\w-]+):\s*oklch\(([^)]*)\)/g)].map(([, k, v]) => [k, v]));
};
const dark = { ...block(':root,\n[data-theme="dark"]') };
const light = { ...dark, ...block('[data-theme="light"]') };
function parse(v) {
  const [l, c, h, , a] = v.replace("/", " / ").split(/\s+/).filter(Boolean).map((x) => (x === "/" ? x : parseFloat(x)));
  return { l, c, h, a: typeof a === "number" ? a : 1 };
}
function toLin({ l, c, h }) {
  const hr = (h * Math.PI) / 180, A = c * Math.cos(hr), B = c * Math.sin(hr);
  const l_ = l + 0.3963377774 * A + 0.2158037573 * B, m_ = l - 0.1055613458 * A - 0.0638541728 * B, s_ = l - 0.0894841775 * A - 1.291485548 * B;
  const L = l_ ** 3, M = m_ ** 3, S = s_ ** 3;
  return [4.0767416621 * L - 3.3077115913 * M + 0.2309699292 * S, -1.2684380046 * L + 2.6097574011 * M - 0.3413193965 * S, -0.0041960863 * L - 0.7034186147 * M + 1.707614701 * S].map((x) => Math.min(1, Math.max(0, x)));
}
const enc = (x) => (x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055);
const dec = (x) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4);
function over(fg, bg) { // alpha composite in sRGB
  const f = toLin(fg).map(enc), b = toLin(bg).map(enc);
  return f.map((x, i) => dec(x * fg.a + b[i] * (1 - fg.a)));
}
const Y = (lin) => 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2];
const ratio = (a, b) => { const [x, y] = [Y(a), Y(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
const pairs = [
  ["ink", "surface"], ["ink-secondary", "surface"], ["ink-muted", "surface"], ["ink-muted", "surface-raised"], ["ink-muted", "ground"],
  ["volt-text", "surface"], ["volt-text", "ground"], ["on-volt", "volt"], ["danger", "surface-raised"], ["ember", "surface"],
  ["cat-workout", "surface"], ["cat-stretch", "surface"], ["cat-weight", "surface"], ["cat-meal", "surface"], ["cat-calories", "surface"],
  ["line-strong", "surface-raised"],
];
for (const [name, t] of [["dark", dark], ["light", light]]) {
  console.log(`\n${name}`);
  for (const [fg, bg] of pairs) {
    const bgc = parse(t[bg]);
    const bgLin = bgc.a < 1 ? over(bgc, parse(t.surface)) : toLin(bgc);
    const fgc = parse(t[fg]);
    const fgLin = fgc.a < 1 ? over(fgc, bgc) : toLin(fgc);
    const r = ratio(fgLin, bgLin);
    const need = fg === "line-strong" ? 3 : 4.5;
    console.log(`${r >= need ? "ok  " : "FAIL"} ${fg} on ${bg}: ${r.toFixed(2)}`);
  }
  // Category text on its own soft badge, composited over surface.
  for (const c of ["workout", "stretch", "weight", "meal", "calories"]) {
    const soft = t[`cat-${c}-soft`] ? parse(t[`cat-${c}-soft`]) : { ...parse(t[`cat-${c}`]), a: 0.16 };
    const bgLin = over(soft, parse(t.surface));
    const r = ratio(toLin(parse(t[`cat-${c}`])), bgLin);
    console.log(`${r >= 4.5 ? "ok  " : "FAIL"} cat-${c} on its badge: ${r.toFixed(2)}`);
  }
}
