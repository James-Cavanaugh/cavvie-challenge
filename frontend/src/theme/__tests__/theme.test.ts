import { beforeAll, describe, expect, it, vi } from "vitest";
import { contrast, ensureContrast, hexToOklch, toHex, type Oklch } from "../color";
import { PALETTES, paletteVars, type Mode } from "../palettes";

function parse(value: string): Oklch {
  const [l, c, h] = value.match(/[\d.]+/g)!.map(Number);
  return { l, c, h };
}

describe("color", () => {
  it("round-trips hex through OKLCH", () => {
    for (const hex of ["#d9e542", "#ff0000", "#0000ff", "#808080"]) expect(toHex(hexToOklch(hex))).toBe(hex);
  });
  it("raises contrast to the requested ratio", () => {
    const bg = { l: 0.25, c: 0, h: 0 };
    expect(contrast(ensureContrast({ l: 0.3, c: 0.1, h: 260 }, bg, 4.5, 1), bg)).toBeGreaterThanOrEqual(4.5);
  });
});

describe("palettes", () => {
  const customs = ["#000000", "#ffffff", "#0000ff", "#ffff00", "#7a0019", "#00ff66", "#777777"];
  const cases: [string, Record<string, string>][] = (["dark", "light"] as Mode[]).flatMap((mode) => [
    ...PALETTES.filter((p) => p.id !== "lime").map((p) => [`${p.id} ${mode}`, paletteVars(p.id, "#000000", mode)] as [string, Record<string, string>]),
    ...customs.map((hex) => [`custom ${hex} ${mode}`, paletteVars("custom", hex, mode)] as [string, Record<string, string>]),
  ]);
  it.each(cases)("%s keeps text readable", (_name, vars) => {
    const c = (a: string, b: string) => contrast(parse(vars[a]), parse(vars[b]));
    for (const ink of ["--ink", "--ink-secondary", "--ink-muted", "--volt-text"]) {
      for (const bg of ["--ground", "--surface", "--surface-raised"]) expect(c(ink, bg), `${ink} on ${bg}`).toBeGreaterThanOrEqual(4.5);
    }
    for (const bg of ["--volt", "--volt-hover", "--volt-press"]) expect(c("--on-volt", bg), `--on-volt on ${bg}`).toBeGreaterThanOrEqual(4.5);
    expect(c("--line-strong", "--surface-raised")).toBeGreaterThanOrEqual(3);
  });
  it("leaves lime to tokens.css and never recolors activity categories", () => {
    expect(paletteVars("lime", "#000000", "dark")).toEqual({});
    for (const [, vars] of cases) expect(Object.keys(vars).some((k) => k.startsWith("--cat-"))).toBe(false);
  });
});

describe("appearance", () => {
  let mod: typeof import("../appearance");
  beforeAll(async () => {
    vi.stubGlobal("window", { matchMedia: () => ({ matches: false, addEventListener() {} }), addEventListener() {} });
    vi.stubGlobal("localStorage", { getItem: () => null, setItem() {} });
    mod = await import("../appearance");
  });
  it("replaces unknown or hostile values with defaults", () => {
    expect(mod.normalize({ theme: "nope", palette: 4, custom: "red;}", intensity: 900, speed: "fast" })).toEqual({ ...mod.DEFAULT_APPEARANCE, intensity: 100 });
    expect(mod.normalize(null)).toEqual(mod.DEFAULT_APPEARANCE);
  });
  it("settles local and account settings", () => {
    const local = { ...mod.DEFAULT_APPEARANCE, theme: "flow" as const, updatedAt: 20 };
    const remote = { ...mod.DEFAULT_APPEARANCE, theme: "signal" as const, updatedAt: 30 };
    expect(mod.reconcile(local, "1", "1", remote)).toEqual({ use: remote, push: false });
    expect(mod.reconcile({ ...local, updatedAt: 40 }, "1", "1", remote).push).toBe(true);
    expect(mod.reconcile({ ...local, updatedAt: 40 }, "2", "1", remote)).toEqual({ use: remote, push: false });
    expect(mod.reconcile(local, "2", "1", null)).toEqual({ use: mod.DEFAULT_APPEARANCE, push: false });
    expect(mod.reconcile(mod.DEFAULT_APPEARANCE, null, "1", null).push).toBe(false);
  });
});
