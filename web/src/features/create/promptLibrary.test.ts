import type { PublicWorkflow } from "@comfy/shared";
import { describe, expect, it } from "vitest";
import { exampleWorkflow } from "../../test/fixtures";
import {
  addToHistory,
  applyPreset,
  cleanName,
  HISTORY_CAP,
  parseHistory,
  parsePresets,
  parseSaved,
  presetBlocker,
  presetValues,
  removeNamed,
  renameNamed,
  type StylePreset,
  saveNamed,
} from "./promptLibrary";

/** The example workflow plus a picture and a LoRA list, as a style preset meets them. */
const workflow: PublicWorkflow = {
  ...exampleWorkflow,
  params: [
    ...exampleWorkflow.params,
    {
      id: "init",
      label: "Start image",
      type: "image",
      default: null,
      required: false,
      advanced: false,
    },
    {
      id: "loras",
      label: "LoRAs",
      type: "modifiers",
      default: [],
      maxCount: 2,
      strength: { min: 0, max: 2, step: 0.05, default: 1 },
      choices: [
        { value: "ink", label: "Ink" },
        { value: "film", label: "Film" },
      ],
      advanced: false,
    },
  ],
};

const preset = (values: Record<string, unknown>, workflowId = workflow.id): StylePreset => ({
  id: "p1",
  name: "Wide ink",
  workflowId,
  values,
});

describe("history", () => {
  it("puts the newest first, drops repeats and blanks, and caps the list", () => {
    expect(addToHistory(["b", "a"], " a ")).toEqual(["a", "b"]);
    expect(addToHistory(["a"], "   ")).toEqual(["a"]);
    const full = Array.from({ length: HISTORY_CAP }, (_, i) => `p${i}`);
    const next = addToHistory(full, "new");
    expect(next).toHaveLength(HISTORY_CAP);
    expect(next[0]).toBe("new");
    expect(next).not.toContain(`p${HISTORY_CAP - 1}`);
  });

  it("reads back only valid, unique strings", () => {
    expect(parseHistory({ a: 1 })).toBeUndefined();
    expect(parseHistory(["a", 3, "", "a", null, "b", "x".repeat(7000)])).toEqual(["a", "b"]);
  });
});

describe("saved lists", () => {
  const list = [
    { id: "1", name: "Fox", prompt: "a fox" },
    { id: "2", name: "Owl", prompt: "an owl" },
  ];

  it("replaces an entry of the same name and refuses a new one when full", () => {
    const fox = { id: "3", name: "fox", prompt: "a red fox" };
    expect(saveNamed(list, fox, 10)?.map((item) => item.id)).toEqual(["3", "2"]);
    expect(saveNamed(list, fox, 2)).toHaveLength(2); // a replacement still fits
    expect(saveNamed(list, { id: "4", name: "Cat", prompt: "a cat" }, 2)).toBeUndefined();
  });

  it("renames and removes by id", () => {
    expect(renameNamed(list, "2", "Night owl")[1]?.name).toBe("Night owl");
    expect(removeNamed(list, "1")).toEqual([list[1]]);
  });

  it("trims names and rejects empty or long ones", () => {
    expect(cleanName("  Fox ")).toBe("Fox");
    expect(cleanName("   ")).toBeUndefined();
    expect(cleanName("x".repeat(61))).toBeUndefined();
  });

  it("drops malformed and duplicate stored entries", () => {
    expect(parseSaved("nope")).toBeUndefined();
    expect(
      parseSaved([
        list[0],
        { id: "1", name: "Dup", prompt: "x" },
        { id: "9", name: "", prompt: "x" },
        4,
      ]),
    ).toEqual([list[0]]);
    expect(
      parsePresets([
        { id: "a", name: "A", workflowId: "example", values: { width: 640 } },
        { id: "b", name: "B", workflowId: "example", values: [] },
        { id: "c", name: "C", values: {} },
      ]),
    ).toEqual([{ id: "a", name: "A", workflowId: "example", values: { width: 640 } }]);
  });
});

describe("style presets", () => {
  it("captures every setting but the prompt, seed and pictures", () => {
    const values = {
      prompt: "a fox",
      width: 640,
      height: 896,
      batch: 2,
      seed: 7,
      init: "img1",
      loras: [],
    };
    expect(presetValues(workflow, values)).toEqual({
      width: 640,
      height: 896,
      batch: 2,
      loras: [],
    });
  });

  it("applies re-validated settings, keeps the given prompt, the seed and the picture", () => {
    const remembered = { prompt: "old", width: 1024, seed: 42, init: "img1", batch: 3 };
    const values = applyPreset({
      workflow,
      preset: preset({
        width: 99999,
        batch: "many",
        seed: 1,
        init: "other",
        prompt: "from the preset",
        loras: [
          { id: "ink", strength: 5 },
          { id: "gone", strength: 1 },
        ],
      }),
      remembered,
      prompt: "a fox",
    });
    expect(values).toMatchObject({
      prompt: "a fox",
      width: 1536, // clamped to the live limit
      height: 1024, // not in the preset: as remembered (default)
      batch: 1, // junk falls back to the default
      seed: 42,
      init: "img1",
      loras: [{ id: "ink", strength: 2 }], // unknown LoRA dropped, strength clamped
    });
  });

  it("keeps the workflow's own prompt when the current screen has none", () => {
    const values = applyPreset({
      workflow,
      preset: preset({}),
      remembered: { prompt: "kept" },
      prompt: undefined,
    });
    expect(values.prompt).toBe("kept");
  });

  it("explains why a preset cannot be applied", () => {
    expect(presetBlocker(preset({}), [workflow])).toBeUndefined();
    expect(presetBlocker(preset({}, "gone"), [workflow])).toMatch(/no longer installed/);
    const broken = { ...workflow, available: false, unavailableReason: "Model missing." };
    expect(presetBlocker(preset({}), [broken])).toBe("Model missing.");
  });
});
