import type { PublicWorkflow } from "@comfy/shared";
import { describe, expect, it } from "vitest";
import { withoutNsfwChoices } from "./nsfwChoices";

function workflow(choices: { value: string; nsfw?: boolean }[]): PublicWorkflow {
  return {
    id: "w",
    name: "W",
    description: "",
    kind: "txt2img",
    nsfw: false,
    available: true,
    unavailableReason: null,
    params: [
      {
        id: "loras",
        label: "LoRAs",
        type: "modifiers",
        advanced: false,
        default: [],
        maxCount: 2,
        strength: { min: 0, max: 1, step: 0.1, default: 1 },
        choices: choices.map((choice) => ({ ...choice, label: choice.value })),
      },
    ],
  } as PublicWorkflow;
}

const values = (w: PublicWorkflow | undefined): string[] => {
  const param = w?.params[0];
  return param?.type === "modifiers" ? param.choices.map((choice) => choice.value) : [];
};

describe("withoutNsfwChoices", () => {
  it("keeps the safe add-ons and drops the nsfw ones", () => {
    const result = withoutNsfwChoices([workflow([{ value: "a" }, { value: "b", nsfw: true }])]);
    expect(values(result[0])).toEqual(["a"]);
  });

  it("removes a menu with nothing left", () => {
    const result = withoutNsfwChoices([workflow([{ value: "b", nsfw: true }])]);
    expect(result[0]?.params).toEqual([]);
  });
});
