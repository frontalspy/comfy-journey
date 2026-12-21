import { describe, expect, it } from "vitest";
import { loraWorkflow } from "../../test/fixtures";
import { withoutNsfwChoices } from "../workflows/nsfwChoices";
import {
  balancedStrengths,
  type ChosenModifier,
  containsTrigger,
  modifierLabels,
  modifiersParam,
  recommendedStrength,
  triggeredModifiers,
} from "./triggerWords";

const param = modifiersParam(loraWorkflow);
if (!param) throw new Error("fixture has no modifiers param");

const added = (
  prompt: string,
  chosen: ChosenModifier[] = [],
  dismissed: string[] = [],
  menu = param,
): string[] =>
  triggeredModifiers({ prompt, param: menu, chosen, dismissed: new Set(dismissed) }).map(
    (entry) => entry.id,
  );

describe("recommendedStrength", () => {
  it("is the LoRA's own strength kept within the range, else the workflow's default", () => {
    const menu = {
      ...param,
      strength: { min: 0, max: 1.5, step: 0.05, default: 0.8 },
      choices: [
        { value: "own", label: "Own", strength: 0.6 },
        { value: "high", label: "High", strength: 3.6 },
        { value: "none", label: "None" },
      ],
    };
    expect(recommendedStrength(menu, "own")).toBe(0.6);
    expect(recommendedStrength(menu, "high")).toBe(1.5);
    expect(recommendedStrength(menu, "none")).toBe(0.8);
    expect(recommendedStrength(menu, "unknown")).toBe(0.8);
  });

  it("is what a trigger word adds the LoRA at", () => {
    const menu = {
      ...param,
      strength: { min: 0, max: 1.5, step: 0.05, default: 0.8 },
      choices: [{ value: "own", label: "Own", strength: 0.6, triggerWords: ["gleam"] }],
    };
    expect(
      triggeredModifiers({ prompt: "a gleam", param: menu, chosen: [], dismissed: new Set() }),
    ).toEqual([{ id: "own", strength: 0.6 }]);
  });
});

describe("balancedStrengths", () => {
  const base = param.strength.default;
  const at = (strength: number, id = "x"): ChosenModifier => ({ id, strength });

  it("leaves a single LoRA alone", () => {
    expect(balancedStrengths(param, [at(base)])).toEqual([at(base)]);
  });

  it("lowers LoRAs at the default strength as more are on, in whole steps", () => {
    const four = balancedStrengths(param, [
      at(base, "a"),
      at(base, "b"),
      at(base, "c"),
      at(base, "d"),
    ]);
    const step = param.strength.step;
    for (const entry of four) {
      expect(entry.strength).toBeCloseTo(Math.round(base / 2 / step) * step, 4);
    }
  });

  it("keeps a strength the person set", () => {
    const result = balancedStrengths(param, [at(base, "a"), at(0.3, "b")]);
    expect(result[1]).toEqual(at(0.3, "b"));
    expect(result[0]?.strength).toBeLessThan(base);
  });
});

describe("containsTrigger", () => {
  it("matches whole words in any case, next to punctuation", () => {
    expect(containsTrigger("A VIVID fox", "vivid")).toBe(true);
    expect(containsTrigger("fox, vivid.", "Vivid")).toBe(true);
    expect(containsTrigger("(vivid)", "vivid")).toBe(true);
    expect(containsTrigger("b3ta", "B3TA")).toBe(true);
  });

  it("does not match inside another word", () => {
    expect(containsTrigger("vividly lit", "vivid")).toBe(false);
    expect(containsTrigger("nonvivid", "vivid")).toBe(false);
    expect(containsTrigger("vivid_fox", "vivid")).toBe(false);
    expect(containsTrigger("b3ta2", "b3ta")).toBe(false);
  });

  it("matches a phrase across any spacing, and only as a whole", () => {
    expect(containsTrigger("a soft   glow on a fox", "soft glow")).toBe(true);
    expect(containsTrigger("a soft\nglow", "soft glow")).toBe(true);
    expect(containsTrigger("a soft glows reel", "soft glow")).toBe(false);
    expect(containsTrigger("a soft fox in a glow", "soft glow")).toBe(false);
  });

  it("ignores empty and one- or two-character words", () => {
    for (const word of ["", "  ", "a", "xl", " x "]) {
      expect(containsTrigger("a xl x fox", word)).toBe(false);
    }
  });

  it("treats regex characters literally", () => {
    expect(containsTrigger("style (v2)", "(v2)")).toBe(true);
    expect(containsTrigger("a.b.c", "a*c")).toBe(false);
  });
});

describe("triggeredModifiers", () => {
  it("adds matching LoRAs at the default strength, in menu order", () => {
    const result = triggeredModifiers({
      prompt: "b3ta photo, vivid",
      param,
      chosen: [],
      dismissed: new Set(),
    });
    expect(result).toEqual([
      { id: "alpha", strength: 0.8 },
      { id: "beta", strength: 0.8 },
    ]);
  });

  it("adds nothing without a match", () => {
    expect(added("a plain fox")).toEqual([]);
  });

  it("skips one already on, without touching it", () => {
    expect(added("vivid b3ta", [{ id: "alpha", strength: 0.2 }])).toEqual(["beta"]);
  });

  it("respects maxCount", () => {
    expect(added("vivid b3ta", [{ id: "delta", strength: 1 }])).toEqual(["alpha"]);
    expect(
      added("vivid", [
        { id: "delta", strength: 1 },
        { id: "beta", strength: 1 },
      ]),
    ).toEqual([]);
  });

  it("never re-adds a dismissed LoRA", () => {
    expect(added("vivid b3ta", [], ["alpha"])).toEqual(["beta"]);
  });

  it("only offers choices in the menu given, so hidden NSFW ones never come back", () => {
    expect(added("gammaword")).toEqual(["gamma"]);
    const safe = modifiersParam(withoutNsfwChoices([loraWorkflow])[0]);
    if (!safe) throw new Error("menu missing");
    expect(added("gammaword", [], [], safe)).toEqual([]);
  });

  it("leaves unknown ids alone and counts them toward the limit", () => {
    expect(added("vivid b3ta", [{ id: "gone", strength: 1 }], ["unknown"])).toEqual(["alpha"]);
  });
});

describe("modifierLabels", () => {
  it("names the LoRAs that are on, skipping unknown ids and bad values", () => {
    const value = [
      { id: "beta", strength: 1 },
      { id: "gone", strength: 1 },
      { id: "alpha", strength: 1 },
    ];
    expect(modifierLabels(param, value)).toEqual(["B3TA", "Alpha Style"]);
    expect(modifierLabels(param, "junk")).toEqual([]);
    expect(modifierLabels(undefined, value)).toEqual([]);
  });
});
