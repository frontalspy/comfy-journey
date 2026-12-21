import type { PublicWorkflow } from "@comfy/shared";
import { describe, expect, it } from "vitest";
import { exampleWorkflow } from "../../test/fixtures";
import { fillPictures, pictureCapacity } from "./attachments";

const edit: PublicWorkflow = {
  ...exampleWorkflow,
  id: "edit",
  kind: "img2img",
  params: [
    ...exampleWorkflow.params,
    { id: "first", label: "First", type: "image", default: null, required: true, advanced: false },
    {
      id: "second",
      label: "Second",
      type: "image",
      default: null,
      required: false,
      advanced: false,
    },
    {
      id: "more",
      label: "More",
      type: "images",
      default: [],
      minCount: 0,
      maxCount: 2,
      advanced: false,
    },
  ],
};

describe("pictureCapacity", () => {
  it("counts single slots and list sizes, and is zero for a text-only workflow", () => {
    expect(pictureCapacity(edit)).toBe(4);
    expect(pictureCapacity(exampleWorkflow)).toBe(0);
  });
});

describe("fillPictures", () => {
  it("fills single slots first, then the list, in order", () => {
    const filled = fillPictures(edit, { prompt: "x" }, ["a", "b", "c", "d"]);
    expect(filled).toMatchObject({ prompt: "x", first: "a", second: "b", more: ["c", "d"] });
  });

  it("empties slots that get nothing, so stale pictures do not stay", () => {
    const filled = fillPictures(edit, { first: "old", second: "old2", more: ["old3"] }, ["a"]);
    expect(filled).toMatchObject({ first: "a", second: null, more: [] });
  });

  it("leaves a text-only workflow's values alone", () => {
    expect(fillPictures(exampleWorkflow, { prompt: "x" }, ["a"])).toEqual({ prompt: "x" });
  });
});
