import { describe, expect, it } from "vitest";
import { macroLine, sumMacros, withMacros } from "../../components/Macros";
import type { FoodItem } from "../../data/types";
import { matchedAlias } from "../search";

const food = (over: Partial<FoodItem> = {}): FoodItem => ({ id: "f", name: "Stew", calories: 0, ...over });

describe("macros on a food", () => {
  it("fills in the calories while nobody typed any", () => {
    const one = withMacros(food(), { protein: 20 });
    expect(one.calories).toBe(80);
    expect(withMacros(one, { fat: 10 }).calories).toBe(170);
  });
  it("leaves typed calories alone", () => {
    expect(withMacros(food({ calories: 300 }), { protein: 20 }).calories).toBe(300);
  });
  it("keeps not known apart from none", () => {
    expect(macroLine([food()])).toBeNull();
    expect(macroLine([food({ protein: 0 })])).toBe("0 g protein · 0 g carbs · 0 g fat");
    expect(sumMacros([food({ protein: 10.4 }), food({ protein: 10.4, carbs: 3 }), food()])).toEqual({ protein: 21, carbs: 3, fat: 0 });
  });
});

describe("matchedAlias", () => {
  const rdl = { name: "Romanian deadlift", aliases: ["RDL", "Hip hinge"] };
  it("names the other name that matched, only when the main one doesn't", () => {
    expect(matchedAlias(rdl, "hip hinge")).toBe("Hip hinge");
    expect(matchedAlias(rdl, "romanian")).toBeNull();
    expect(matchedAlias(rdl, "")).toBeNull();
  });
});
