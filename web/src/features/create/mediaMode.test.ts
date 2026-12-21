import type { PublicWorkflow } from "@comfy/shared";
import { describe, expect, it } from "vitest";
import { exampleWorkflow } from "../../test/fixtures";
import { carryValues } from "./formValues";
import { draftPartner, firstWorkflowOfMode, modeOfKind } from "./mediaMode";

const make = (id: string, patch: Partial<PublicWorkflow>): PublicWorkflow => ({
  ...exampleWorkflow,
  id,
  ...patch,
});

describe("mediaMode", () => {
  const video = make("video", { kind: "t2v" });
  const draft = make("draft-video", { kind: "t2v", draftOf: "video" });
  const workflows = [make("photo", {}), draft, video];

  it("maps video kinds to video and the rest to image", () => {
    expect(modeOfKind("t2v")).toBe("video");
    expect(modeOfKind("i2v")).toBe("video");
    expect(modeOfKind("upscale")).toBe("image");
  });

  it("never picks a draft as a mode's workflow", () => {
    expect(firstWorkflowOfMode(workflows, "video")?.id).toBe("video");
  });

  it("falls back to an unavailable workflow when none can run", () => {
    expect(firstWorkflowOfMode([make("v", { kind: "t2v", available: false })], "video")?.id).toBe(
      "v",
    );
  });

  it("pairs a draft with its full workflow, both ways", () => {
    expect(draftPartner(workflows, video)?.id).toBe("draft-video");
    expect(draftPartner(workflows, draft)?.id).toBe("video");
    expect(draftPartner(workflows, workflows[0] as PublicWorkflow)).toBeUndefined();
  });
});

describe("carryValues", () => {
  it("brings the prompt across but keeps the target's own seed", () => {
    const from = make("a", {
      params: [
        { id: "prompt", label: "P", type: "text", default: "", multiline: true, advanced: false },
        { id: "seed", label: "S", type: "seed", default: -1, advanced: false },
      ],
    });
    const to = make("b", { params: from.params });
    const result = carryValues(from, { prompt: "a fox", seed: 5 }, to, { seed: 9 });
    expect(result).toEqual({ prompt: "a fox", seed: 9 });
  });

  it("carries a setting the person changed, but leaves one still at the old default alone", () => {
    const negative = (defaultText: string) =>
      ({
        id: "negative",
        label: "N",
        type: "text",
        default: defaultText,
        multiline: true,
        advanced: true,
      }) as const;
    const from = make("a", { params: [negative("old default")] });
    const to = make("b", { params: [negative("new default")] });

    expect(carryValues(from, { negative: "old default" }, to, undefined)).toEqual({
      negative: "new default",
    });
    expect(carryValues(from, { negative: "no hands" }, to, undefined)).toEqual({
      negative: "no hands",
    });
  });
});
